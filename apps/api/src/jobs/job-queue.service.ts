import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import { APP_CONFIG, type AppConfig } from '../config/env';

export const QUEUE = {
  notifications: 'notifications',
  maintenance: 'maintenance',
  matching: 'matching',
  /**
   * Text-alert outbox sweep (ADR 0019). A queue of its own: workers from an older release never
   * listen to it, so a rolling deploy cannot fail its jobs as unknown.
   */
  outbox: 'outbox',
  deadLetter: 'dead-letter',
} as const;

export interface InvitationSmsJob {
  invitationId: string;
  /** 1 for the first send, 2 for the resend. Makes the job idempotent. */
  sendNumber: number;
}

export interface DeadLetterJob {
  queue: string;
  jobName: string;
  jobId: string | undefined;
  attempts: number;
  failedReason: string;
  /** Ids only — never personal data. */
  refs: Record<string, string | number>;
}

export function redisConnection(url: string, producer: boolean): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    // IPv4 or IPv6: Railway's private network (redis.railway.internal) can be IPv6-only.
    family: 0,
    // Workers must retry forever; producers fail fast so API requests never hang on Redis.
    maxRetriesPerRequest: producer ? 1 : null,
    enableOfflineQueue: !producer,
  };
}

export function queuePrefix(config: AppConfig): string {
  return config.env === 'test' ? 'alarina-test' : 'alarina';
}

const NOTIFICATION_DEFAULTS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 7 * 86_400 },
};

/** Producer side of the job queues (ADR 0012). Workers live in WorkersService. */
@Injectable()
export class JobQueueService implements OnModuleDestroy {
  private readonly queues: Record<keyof typeof QUEUE, Queue>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const opts = {
      connection: redisConnection(config.redisUrl, true),
      prefix: queuePrefix(config),
    };
    this.queues = {
      notifications: new Queue(QUEUE.notifications, opts),
      maintenance: new Queue(QUEUE.maintenance, opts),
      matching: new Queue(QUEUE.matching, opts),
      outbox: new Queue(QUEUE.outbox, opts),
      deadLetter: new Queue(QUEUE.deadLetter, opts),
    };
  }

  queue(name: keyof typeof QUEUE): Queue {
    return this.queues[name];
  }

  async enqueueInvitationSms(job: InvitationSmsJob): Promise<void> {
    await this.queues.notifications.add('invitation-sms', job, {
      ...NOTIFICATION_DEFAULTS,
      // Deduplicates double-clicks and retried requests. (BullMQ ids may not contain ':')
      jobId: `invitation-sms-${job.invitationId}-${job.sendNumber}`,
    });
  }

  async enqueueInvitationEmail(job: InvitationSmsJob): Promise<void> {
    await this.queues.notifications.add('invitation-email', job, {
      ...NOTIFICATION_DEFAULTS,
      jobId: `invitation-email-${job.invitationId}-${job.sendNumber}`,
    });
  }

  async deadLetter(job: DeadLetterJob): Promise<void> {
    await this.queues.deadLetter.add('dead-letter', job, { removeOnComplete: false });
  }

  async ping(): Promise<boolean> {
    try {
      // A cheap round-trip; the producer connection fails fast when Redis is unreachable.
      await this.queues.notifications.getJobCounts('waiting');
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(Object.values(this.queues).map((q) => q.close()));
  }
}
