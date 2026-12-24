import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { FailureSource } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const HOUR = 3_600_000;
const FLUSH_EVERY_MS = 60_000;
/** Kept in memory while the database is unreachable; beyond this, the oldest hours are dropped. */
const MAX_PENDING_KEYS = 2_000;

/** Labels must be templates or class names: strip anything that could be an id, address or token. */
export function failureLabel(text: string | undefined, max: number): string {
  if (!text) return 'unknown';
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[token]')
    .replace(/\b\d{4,}\b/g, ':n')
    .slice(0, max);
}

/**
 * Counts failures by hour (ADR 0076): unhandled API errors, background jobs that ran out of
 * retries, and email and push sends that failed. Counts are kept in memory and added to the
 * database once a minute, so a database outage never loses them and a failing request never waits
 * on a write.
 */
@Injectable()
export class FailureLogService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('FailureLog');
  private pending = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.monitoring.enabled) return;
    this.timer = setInterval(() => void this.flush(), FLUSH_EVERY_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  record(source: FailureSource, name: string | undefined, type: string | undefined, at = new Date()): void {
    const hour = new Date(Math.floor(at.getTime() / HOUR) * HOUR).toISOString();
    const key = JSON.stringify([hour, source, failureLabel(name, 120), failureLabel(type, 60)]);
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
    if (this.pending.size > MAX_PENDING_KEYS) {
      const oldest = [...this.pending.keys()].sort()[0];
      if (oldest) this.pending.delete(oldest);
    }
  }

  /** Adds pending counts to the hourly rows. Safe to call any time; tests call it directly. */
  async flush(): Promise<void> {
    if (this.pending.size === 0) return;
    const batch = this.pending;
    this.pending = new Map();
    for (const [key, n] of batch) {
      const [hour, source, name, type] = JSON.parse(key) as [string, string, string, string];
      try {
        await this.prisma.$executeRaw`
          INSERT INTO "system_failure_buckets" ("hour", "source", "name", "type", "count", "updated_at")
          VALUES (${new Date(hour)}, ${source}, ${name}, ${type}, ${n}, now())
          ON CONFLICT ("hour", "source", "name", "type")
          DO UPDATE SET "count" = "system_failure_buckets"."count" + EXCLUDED."count", "updated_at" = now()`;
      } catch {
        // Database unreachable: keep the count for the next flush.
        this.pending.set(key, (this.pending.get(key) ?? 0) + n);
      }
    }
    if (this.pending.size > 0) this.logger.warn({ waiting: this.pending.size }, 'Failure counts waiting for the database');
  }
}
