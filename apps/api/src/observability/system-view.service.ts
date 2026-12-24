import { Inject, Injectable } from '@nestjs/common';
import type {
  FailureGroup,
  FailureHour,
  FailureSource,
  ProviderView,
  SystemComponentKey,
  SystemDay,
  SystemIncidentView,
  SystemView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { JobQueueService, QUEUE } from '../jobs/job-queue.service';
import { PrismaService } from '../prisma/prisma.service';
import { COMPONENT_LABELS, SystemMonitorService } from './system-monitor.service';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Africa/Lagos is UTC+1 all year. */
const LAGOS_OFFSET = HOUR;
const SOURCES: FailureSource[] = ['api', 'job', 'email', 'push'];
const COMPONENTS = Object.keys(COMPONENT_LABELS) as SystemComponentKey[];

export function lagosDayStart(t: number): number {
  return Math.floor((t + LAGOS_OFFSET) / DAY) * DAY - LAGOS_OFFSET;
}

function overlapMinutes(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart)) / MINUTE;
}

/**
 * Per-day down and slow minutes for one part over the last 30 Lagos days, and the share of tracked
 * time it was up. Exported for tests.
 */
export function uptimeDays(
  incidents: { severity: string; startedAt: Date; endedAt: Date | null }[],
  trackedSince: Date | null,
  now: number,
): { days: SystemDay[]; uptime30d: number | null } {
  const days: SystemDay[] = [];
  let tracked = 0;
  let down = 0;
  const today = lagosDayStart(now);
  const since = trackedSince?.getTime() ?? null;
  for (let i = 29; i >= 0; i--) {
    const start = today - i * DAY;
    const end = Math.min(start + DAY, now);
    const from = since === null ? end : Math.max(start, since);
    let downMinutes = 0;
    let slowMinutes = 0;
    for (const inc of incidents) {
      const m = overlapMinutes(inc.startedAt.getTime(), inc.endedAt?.getTime() ?? now, from, end);
      if (inc.severity === 'DOWN') downMinutes += m;
      else slowMinutes += m;
    }
    const trackedMinutes = Math.max(0, (end - from) / MINUTE);
    tracked += trackedMinutes;
    down += Math.min(downMinutes, trackedMinutes);
    days.push({
      day: new Date(start + LAGOS_OFFSET).toISOString().slice(0, 10),
      downMinutes: Math.round(downMinutes),
      slowMinutes: Math.round(slowMinutes),
      tracked: trackedMinutes > 0,
    });
  }
  return { days, uptime30d: tracked > 0 ? Math.max(0, 1 - down / tracked) : null };
}

/** Builds the System page (ADR 0076). States, codes and counts only. */
@Injectable()
export class SystemViewService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
    private readonly monitor: SystemMonitorService,
  ) {}

  async view(nowDate = new Date()): Promise<SystemView> {
    const now = nowDate.getTime();
    const monthAgo = new Date(lagosDayStart(now) - 29 * DAY);
    const dayAgo = new Date(now - DAY);
    const weekAgo = new Date(now - 7 * DAY);
    const p = this.prisma;

    const [heartbeat, incidents, buckets, overdueNotifications, failedNotifications24h, queues] = await Promise.all([
      p.systemHeartbeat.findUnique({ where: { id: 'api' } }),
      p.systemIncident.findMany({
        where: { OR: [{ endedAt: null }, { endedAt: { gt: monthAgo } }] },
        orderBy: { startedAt: 'desc' },
        take: 500,
      }),
      p.systemFailureBucket.findMany({ where: { hour: { gte: new Date(Math.floor(weekAgo.getTime() / HOUR) * HOUR) } } }),
      p.notification.count({ where: { status: 'PENDING', dueAt: { lt: new Date(now - 10 * MINUTE) } } }),
      p.notification.count({ where: { status: 'FAILED', closedAt: { gt: dayAgo } } }),
      this.queueCounts(),
    ]);

    const live = this.monitor.snapshot();
    const components = COMPONENTS.map((key) => {
      const s = live.get(key)!;
      const mine = incidents.filter((i) => i.component === key);
      const { days, uptime30d } = uptimeDays(mine, heartbeat?.since ?? null, now);
      return {
        key,
        label: COMPONENT_LABELS[key],
        status: s.status,
        reason: s.reason,
        latencyMs: s.latencyMs,
        checkedAt: s.checkedAt?.toISOString() ?? null,
        since: s.since?.toISOString() ?? null,
        uptime30d,
        days,
      };
    });

    const incidentViews: SystemIncidentView[] = incidents.slice(0, 60).map((i) => ({
      id: i.id,
      component: i.component,
      severity: i.severity === 'SLOW' ? 'SLOW' : 'DOWN',
      reason: i.reason,
      startedAt: i.startedAt.toISOString(),
      endedAt: i.endedAt?.toISOString() ?? null,
    }));

    return {
      checkedAt: nowDate.toISOString(),
      monitoring: this.config.monitoring.enabled,
      trackedSince: heartbeat?.since.toISOString() ?? null,
      components,
      incidents: incidentViews,
      failures: summariseFailures(buckets, now),
      queues: { ...queues, overdueNotifications, failedNotifications24h },
      providers: this.providers(),
    };
  }

  private async queueCounts(): Promise<{ failedJobs: number | null; deadLetters: number | null; waitingJobs: number | null }> {
    try {
      let failedJobs = 0;
      let waitingJobs = 0;
      for (const name of Object.keys(QUEUE) as (keyof typeof QUEUE)[]) {
        if (name === 'deadLetter') continue;
        const c = await this.jobs.queue(name).getJobCounts('failed', 'waiting');
        failedJobs += c.failed ?? 0;
        waitingJobs += c.waiting ?? 0;
      }
      const dl = await this.jobs.queue('deadLetter').getJobCounts('waiting', 'completed', 'failed');
      return { failedJobs, waitingJobs, deadLetters: (dl.waiting ?? 0) + (dl.completed ?? 0) + (dl.failed ?? 0) };
    } catch {
      // Redis unreachable: the Redis part shows it.
      return { failedJobs: null, deadLetters: null, waitingJobs: null };
    }
  }

  private providers(): ProviderView[] {
    const c = this.config;
    const deployed = c.env === 'production' || c.env === 'staging';
    const out: ProviderView[] = [];
    const add = (key: string, label: string, state: ProviderView['state'], note: string) => out.push({ key, label, state, note });

    add('email', 'Email (Brevo)', c.email.provider === 'mock' ? (deployed ? 'off' : 'test') : 'on',
      c.email.provider === 'brevo' ? 'SMTP relay' : c.email.provider === 'brevo-api' ? 'Brevo API' : 'Development mock');
    add('push', 'Push notifications (Expo)', c.push.provider === 'expo' ? 'on' : c.push.provider === 'mock' ? 'test' : 'off',
      c.push.provider === 'expo' ? 'Expo push service' : 'Not sending');
    add('id', 'ID checks (Dojah)', c.verification.dojah ? (c.verification.dojah.env === 'live' ? 'on' : 'test') : deployed ? 'off' : 'test',
      c.verification.dojah ? (c.verification.dojah.env === 'live' ? 'Live keys' : 'Sandbox keys') : c.recommenders.vouchedLaunch ? 'Vouched launch stands in' : 'Development mock');
    add('payments', 'Web payments (Paystack)', c.plus.provider === 'paystack' ? (c.plus.paystackSecret?.startsWith('sk_live_') ? 'on' : 'test') : c.plus.paywall ? 'off' : 'test',
      c.plus.provider === 'paystack' ? (c.plus.paystackSecret?.startsWith('sk_live_') ? 'Live key' : 'Test key') : c.plus.paywall ? 'Paywall on without Paystack' : 'Paywall off');
    add('stores', 'App store purchases (RevenueCat)', c.plus.revenueCatSecret ? 'on' : 'off', c.plus.revenueCatSecret ? 'Webhook secret set' : 'Not set up');
    add('google', 'Continue with Google', c.google.mode === 'google' ? 'on' : c.google.mode === 'mock' ? 'test' : 'off', c.google.mode === 'google' ? 'Live' : c.google.mode === 'mock' ? 'Mock' : 'Off');
    add('apple', 'Sign in with Apple', c.apple.mode === 'apple' ? 'on' : c.apple.mode === 'mock' ? 'test' : 'off', c.apple.mode === 'apple' ? 'Live' : c.apple.mode === 'mock' ? 'Mock' : 'Off');
    add('photos', 'Photo checks', c.safety.photoScreening && c.safety.faceCheck ? 'on' : c.safety.photoScreening || c.safety.faceCheck ? 'test' : 'off',
      [c.safety.photoScreening && 'Screening', c.safety.faceCheck && 'Face check'].filter(Boolean).join(' + ') || 'Off');
    add('sentry', 'Crash reports (Sentry)', process.env.SENTRY_DSN ? 'on' : 'off', process.env.SENTRY_DSN ? 'API reporting' : 'Add SENTRY_DSN');
    add('sentry-read', 'Sentry issues on this page', c.monitoring.sentry ? 'on' : 'off', c.monitoring.sentry ? `${c.monitoring.sentry.projects.length} projects` : 'Add SENTRY_API_TOKEN and SENTRY_ORG');
    add('posthog', 'Usage funnel (PostHog)', c.monitoring.posthog ? 'on' : 'off', c.monitoring.posthog ? 'Reading events' : 'Add POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID');
    return out;
  }
}

/** Hourly series for the last 24 hours, the biggest groups, and totals. Exported for tests. */
export function summariseFailures(
  buckets: { hour: Date; source: string; name: string; type: string; count: number }[],
  now: number,
): SystemView['failures'] {
  const thisHour = Math.floor(now / HOUR) * HOUR;
  const hours: FailureHour[] = [];
  for (let i = 23; i >= 0; i--) hours.push({ hour: new Date(thisHour - i * HOUR).toISOString(), api: 0, job: 0, email: 0, push: 0 });
  const first = thisHour - 23 * HOUR;
  const zero = (): Record<FailureSource, number> => ({ api: 0, job: 0, email: 0, push: 0 });
  const last24h = zero();
  const last7d = zero();
  const groups = new Map<string, FailureGroup>();
  for (const b of buckets) {
    if (!SOURCES.includes(b.source as FailureSource)) continue;
    const source = b.source as FailureSource;
    const t = b.hour.getTime();
    last7d[source] += b.count;
    if (t < first) continue;
    last24h[source] += b.count;
    hours[Math.min(23, Math.round((t - first) / HOUR))]![source] += b.count;
    const key = `${source}|${b.name}|${b.type}`;
    const g = groups.get(key);
    if (g) {
      g.count += b.count;
      if (b.hour.toISOString() > g.lastAt) g.lastAt = b.hour.toISOString();
    } else groups.set(key, { source, name: b.name, type: b.type, count: b.count, lastAt: b.hour.toISOString() });
  }
  const top = [...groups.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt)).slice(0, 15);
  return { hours, top, last24h, last7d };
}
