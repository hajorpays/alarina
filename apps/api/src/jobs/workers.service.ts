import { DatePlansService } from '../date-plans/date-plans.service';
import { FriendIntroductionsService } from '../friend-introductions/friend-introductions.service';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { FailureLogService } from '../observability/failure-log.service';
import { InvitationDeliveryService } from '../nominations/invitation-delivery.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReferralsService } from '../plus/referrals.service';
import { InviteBonusService } from '../plus/invite-bonus.service';
import {
  JobQueueService,
  QUEUE,
  queuePrefix,
  redisConnection,
  type InvitationSmsJob,
} from './job-queue.service';

const MAINTENANCE_EVERY_MS = 15 * 60_000;

/**
 * Runs BullMQ workers in-process when RUN_WORKERS=true (ADR 0012). Processors are plain service
 * methods, so tests call them directly without a worker.
 */
@Injectable()
export class WorkersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkersService.name);
  private workers: Worker[] = [];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jobs: JobQueueService,
    private readonly delivery: InvitationDeliveryService,
    private readonly maintenance: MaintenanceService,
    private readonly datePlans: DatePlansService,
    private readonly introductions: FriendIntroductionsService,
    private readonly matching: MatchingService,
    private readonly notifications: NotificationsService,
    private readonly referrals: ReferralsService,
    private readonly inviteBonus: InviteBonusService,
    private readonly failures: FailureLogService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.config.runWorkers) return;
    const opts = {
      connection: redisConnection(this.config.redisUrl, false),
      prefix: queuePrefix(this.config),
    };

    const notifications = new Worker<InvitationSmsJob>(
      QUEUE.notifications,
      async (job) => {
        if (job.name === 'invitation-sms') return this.delivery.deliverSms(job.data);
        if (job.name === 'invitation-email') return this.delivery.deliverEmail(job.data);
        throw new Error(`Unknown notification job ${job.name}`);
      },
      { ...opts, concurrency: 5 },
    );
    // Referral rewards (ADR 0066) ride along: they go out only on Mondays and each one once.
    const maintenance = new Worker(QUEUE.maintenance, async () => {
      const result = await this.maintenance.run();
      await this.referrals.sweep();
      // Extra Interested for bringing a friend (ADR 0071): each reward once, as soon as it's earned.
      await this.inviteBonus.sweep();
      return result;
    }, {
      ...opts,
      concurrency: 1,
    });

    // One run at a time; each run is idempotent (pair locks, history checks).
    const matching = new Worker(QUEUE.matching, () => this.matching.tick(), {
      ...opts,
      concurrency: 1,
    });

    // Rows carry their own timing and claims, so a sweep is always safe to run (ADR 0019).
    // Safe Date check-ins (ADR 0078) ride along: they must be on time, so every minute too.
    const outbox = new Worker(QUEUE.outbox, async () => {
      const result = await this.notifications.sweep();
      await this.datePlans.sweep();
      await this.introductions.sweep();
      return result;
    }, {
      ...opts,
      concurrency: 1,
    });

    for (const w of [notifications, maintenance, matching, outbox]) {
      w.on('failed', (job, err) => void this.onFailed(w.name, job, err));
      w.on('error', (err) =>
        this.logger.error({ queue: w.name, err: err.message }, 'Worker error'),
      );
    }
    this.workers = [notifications, maintenance, matching, outbox];

    await this.jobs.queue('maintenance').upsertJobScheduler(
      'maintenance-every-15m',
      { every: MAINTENANCE_EVERY_MS },
      {
        name: 'maintenance',
        data: {},
      },
    );
    await this.jobs
      .queue('matching')
      .upsertJobScheduler(
        'matching-run',
        { every: this.config.matching.intervalMinutes * 60_000 },
        { name: 'matching-run', data: {} },
      );
    // Out-of-app nudges (ADR 0019): the outbox is swept every minute; rows carry their own timing.
    await this.jobs.queue('outbox').upsertJobScheduler(
      'notify-sweep-every-minute',
      { every: 60_000 },
      {
        name: 'notify-sweep',
        data: {},
        opts: { attempts: 1, removeOnComplete: 100, removeOnFail: 100 },
      },
    );
    this.logger.log('Background workers started');
  }

  private async onFailed(queue: string, job: Job | undefined, err: Error): Promise<void> {
    if (!job) return;
    const attempts = job.opts.attempts ?? 1;
    this.logger.warn(
      { queue, job: job.name, attempt: job.attemptsMade, of: attempts, err: err.message },
      'Job attempt failed',
    );
    if (job.attemptsMade < attempts) return;
    // Out of retries: counted for the System page (ADR 0076).
    this.failures.record('job', `${queue}/${job.name}`, err.name);
    const data = job.data as Partial<InvitationSmsJob>;
    await this.jobs.deadLetter({
      queue,
      jobName: job.name,
      jobId: job.id,
      attempts: job.attemptsMade,
      failedReason: err.message.slice(0, 200),
      refs: data.invitationId
        ? { invitationId: data.invitationId, sendNumber: data.sendNumber ?? 0 }
        : {},
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.close()));
  }
}
