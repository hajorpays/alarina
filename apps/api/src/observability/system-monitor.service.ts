import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ComponentStatus, SystemComponentKey } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { JobQueueService } from '../jobs/job-queue.service';
import { PrismaService } from '../prisma/prisma.service';

export const CHECK_EVERY_MS = 60_000;
/** A gap this long between heartbeats means the API was not running. */
export const HEARTBEAT_GAP_MS = 3 * 60_000;
const PROBE_TIMEOUT_MS = 5_000;
const SLOW_MS = { DATABASE: 1_000, REDIS: 500 } as const;
/** Checks in a row before an incident opens: one blip is not downtime. */
const DOWN_AFTER = 2;
const SLOW_AFTER = 3;
/** The outbox sweep runs every minute; no finished run for this long means the workers stalled. */
const WORKERS_STALLED_MS = 5 * 60_000;
/** Email is checked less often: each check opens a connection to the provider. */
const EMAIL_EVERY = 10;

export interface ProbeResult {
  status: Exclude<ComponentStatus, 'unknown'>;
  reason?: string;
  latencyMs?: number;
}

export interface ComponentState {
  status: ComponentStatus;
  reason: string | null;
  latencyMs: number | null;
  checkedAt: Date | null;
  since: Date | null;
}

interface OpenIncident {
  id: string | null;
  severity: 'DOWN' | 'SLOW';
  reason: string;
  startedAt: Date;
  /** Set when it ended but the database couldn't be told yet. */
  endedAt: Date | null;
}

export const COMPONENT_LABELS: Record<SystemComponentKey, string> = {
  API: 'API server',
  DATABASE: 'Database',
  REDIS: 'Redis & queues',
  WORKERS: 'Background jobs',
  EMAIL: 'Email delivery',
};

const PROBED: Exclude<SystemComponentKey, 'API'>[] = ['DATABASE', 'REDIS', 'WORKERS', 'EMAIL'];

function withTimeout<T>(p: Promise<T>, ms = PROBE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error('failed'));
      },
    );
  });
}

function reasonOf(err: unknown): string {
  const e = err as { code?: unknown; responseCode?: unknown; status?: unknown };
  if (e?.code === 'timeout') return 'timeout';
  if (e?.code === 'EAUTH' || e?.responseCode === 535 || e?.status === 401) return 'auth';
  if (typeof e?.code === 'string' && /^E[A-Z]+$/.test(e.code)) return e.code.toLowerCase().slice(0, 40);
  return 'unreachable';
}

/**
 * The API watches its own parts (ADR 0076): every minute it checks the database, Redis, the
 * background workers and (every ten minutes) the email provider, and records when each one goes
 * down or gets slow and when it comes back. A heartbeat row shows gaps when the API itself was
 * not running. Incidents are written when the database can take them, so a database outage is
 * still recorded once it ends.
 */
@Injectable()
export class SystemMonitorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('SystemMonitor');
  private readonly bootAt = new Date();
  private timer: NodeJS.Timeout | null = null;
  private ticks = 0;
  private running = false;
  private readonly state = new Map<SystemComponentKey, ComponentState>();
  private readonly streak = new Map<SystemComponentKey, { status: ComponentStatus; n: number }>();
  private readonly open = new Map<SystemComponentKey, OpenIncident>();
  /** Incidents that ended before the database could be told. */
  private closed: (OpenIncident & { component: SystemComponentKey })[] = [];
  /** Test hook: replace a probe. */
  probes: Partial<Record<SystemComponentKey, () => Promise<ProbeResult>>> = {};

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {
    for (const k of Object.keys(COMPONENT_LABELS) as SystemComponentKey[]) {
      this.state.set(k, { status: 'unknown', reason: null, latencyMs: null, checkedAt: null, since: null });
    }
    this.state.set('API', { status: 'ok', reason: null, latencyMs: null, checkedAt: this.bootAt, since: this.bootAt });
  }

  onModuleInit(): void {
    if (!this.config.monitoring.enabled) return;
    // Never hold up start-up: the first check runs in the background.
    void this.start();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async start(): Promise<void> {
    await this.recordBoot().catch((err: unknown) => this.logger.warn({ reason: reasonOf(err) }, 'Could not record start-up'));
    await this.tick();
    this.timer = setInterval(() => void this.tick(), CHECK_EVERY_MS);
    this.timer.unref();
    this.logger.log('System monitor started');
  }

  /** Current state of every part, for the System page. */
  snapshot(): Map<SystemComponentKey, ComponentState> {
    return this.state;
  }

  /**
   * On start-up: a long gap since the last heartbeat was API downtime. Incidents a previous
   * process left open ended, at the latest, when it last beat.
   */
  async recordBoot(now = this.bootAt): Promise<void> {
    const last = await this.prisma.systemHeartbeat.findUnique({ where: { id: 'api' } });
    if (last && now.getTime() - last.beatAt.getTime() > HEARTBEAT_GAP_MS) {
      await this.prisma.systemIncident.create({
        data: { component: 'API', severity: 'DOWN', reason: 'not_running', startedAt: last.beatAt, endedAt: now },
      });
    }
    if (last) {
      const stale = await this.prisma.systemIncident.findMany({ where: { endedAt: null }, select: { id: true, startedAt: true } });
      for (const s of stale) {
        await this.prisma.systemIncident.update({
          where: { id: s.id },
          data: { endedAt: s.startedAt > last.beatAt ? s.startedAt : last.beatAt },
        });
      }
    }
    await this.prisma.systemHeartbeat.upsert({
      where: { id: 'api' },
      create: { id: 'api', beatAt: now, bootAt: now, since: now },
      update: { beatAt: now, bootAt: now },
    });
  }

  /** One round of checks. Public so tests can drive it. */
  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      this.ticks += 1;
      for (const key of PROBED) {
        if (key === 'EMAIL' && this.ticks % EMAIL_EVERY !== 1 && this.state.get('EMAIL')!.status !== 'down') continue;
        const result = await this.probe(key);
        this.apply(key, result, now);
      }
      await this.persist(now);
    } finally {
      this.running = false;
    }
  }

  private async probe(key: Exclude<SystemComponentKey, 'API'>): Promise<ProbeResult> {
    const custom = this.probes[key];
    if (custom) return custom();
    const t0 = Date.now();
    try {
      switch (key) {
        case 'DATABASE': {
          await withTimeout(this.prisma.$queryRaw`SELECT 1`);
          const ms = Date.now() - t0;
          return { status: ms > SLOW_MS.DATABASE ? 'slow' : 'ok', reason: ms > SLOW_MS.DATABASE ? 'slow_reply' : undefined, latencyMs: ms };
        }
        case 'REDIS': {
          const client = await withTimeout(this.jobs.queue('notifications').client);
          await withTimeout((client as unknown as { ping(): Promise<string> }).ping());
          const ms = Date.now() - t0;
          return { status: ms > SLOW_MS.REDIS ? 'slow' : 'ok', reason: ms > SLOW_MS.REDIS ? 'slow_reply' : undefined, latencyMs: ms };
        }
        case 'WORKERS': {
          if (!this.config.runWorkers) return { status: 'off', reason: 'not_run_here' };
          if (this.state.get('REDIS')!.status === 'down') return { status: 'down', reason: 'redis_down' };
          const q = this.jobs.queue('outbox');
          const [done, failed] = await withTimeout(Promise.all([q.getCompleted(0, 0), q.getFailed(0, 0)]));
          const last = Math.max(0, ...[...done, ...failed].map((j) => j.finishedOn ?? 0));
          const upFor = Date.now() - this.bootAt.getTime();
          if (upFor > WORKERS_STALLED_MS && Date.now() - last > WORKERS_STALLED_MS) return { status: 'down', reason: 'stalled' };
          return { status: 'ok', latencyMs: last ? Date.now() - last : undefined };
        }
        case 'EMAIL': {
          if (!this.email.verify) return { status: 'off', reason: 'not_set_up' };
          await withTimeout(this.email.verify(), 15_000);
          return { status: 'ok', latencyMs: Date.now() - t0 };
        }
      }
      return { status: 'off' };
    } catch (err) {
      return { status: 'down', reason: reasonOf(err), latencyMs: Date.now() - t0 };
    }
  }

  /** Updates the live state and opens or closes incidents after enough checks in a row. */
  apply(key: SystemComponentKey, r: ProbeResult, now: Date): void {
    const prev = this.state.get(key)!;
    const s = this.streak.get(key);
    const n = s && s.status === r.status ? s.n + 1 : 1;
    this.streak.set(key, { status: r.status, n });
    this.state.set(key, {
      status: r.status,
      reason: r.reason ?? null,
      latencyMs: r.latencyMs ?? null,
      checkedAt: now,
      since: prev.status === r.status && prev.since ? prev.since : now,
    });

    const open = this.open.get(key);
    const wanted: 'DOWN' | 'SLOW' | null =
      r.status === 'down' && n >= DOWN_AFTER ? 'DOWN' : r.status === 'slow' && n >= SLOW_AFTER ? 'SLOW' : null;
    if (r.status === 'ok' || r.status === 'off') {
      if (open) this.close(key, open, now);
      return;
    }
    if (!wanted || open?.severity === wanted) return;
    if (open) this.close(key, open, now);
    // It started at the first failing check, not when the threshold was reached.
    const startedAt = new Date(now.getTime() - (n - 1) * CHECK_EVERY_MS);
    this.open.set(key, { id: null, severity: wanted, reason: (r.reason ?? 'unreachable').slice(0, 40), startedAt, endedAt: null });
    this.logger.warn({ component: key, severity: wanted, reason: r.reason }, 'Incident started');
  }

  private close(key: SystemComponentKey, inc: OpenIncident, now: Date): void {
    this.open.delete(key);
    this.closed.push({ ...inc, component: key, endedAt: now });
    this.logger.log({ component: key, severity: inc.severity, minutes: Math.round((now.getTime() - inc.startedAt.getTime()) / 60_000) }, 'Incident ended');
  }

  /** Writes the heartbeat and any incident changes; keeps them for later if the database is down. */
  private async persist(now: Date): Promise<void> {
    try {
      await this.prisma.systemHeartbeat.upsert({
        where: { id: 'api' },
        create: { id: 'api', beatAt: now, bootAt: this.bootAt, since: this.bootAt },
        update: { beatAt: now },
      });
      for (const [component, inc] of this.open) {
        if (inc.id) continue;
        const row = await this.prisma.systemIncident.create({
          data: { component, severity: inc.severity, reason: inc.reason, startedAt: inc.startedAt },
        });
        inc.id = row.id;
      }
      const closed = this.closed;
      this.closed = [];
      for (let i = 0; i < closed.length; i++) {
        const inc = closed[i]!;
        try {
          if (inc.id) await this.prisma.systemIncident.update({ where: { id: inc.id }, data: { endedAt: inc.endedAt } });
          else
            await this.prisma.systemIncident.create({
              data: { component: inc.component, severity: inc.severity, reason: inc.reason, startedAt: inc.startedAt, endedAt: inc.endedAt },
            });
        } catch (err) {
          this.closed.push(...closed.slice(i));
          throw err;
        }
      }
    } catch {
      // Database unreachable: its own incident is open; everything is written once it's back.
    }
  }
}
