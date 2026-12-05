import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { QUEUE, JobQueueService } from '../jobs/job-queue.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';

/**
 * Operational metrics in Prometheus format (ADR 0018). Labels are route *templates*
 * (`/api/v1/introductions/:id`), status codes and queue names only — never ids, phone numbers or
 * anything a person typed. Business metrics live in analytics, not here.
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpRequests = new Counter({
    name: 'alarina_http_requests_total',
    help: 'HTTP requests by method, route template and status',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [this.registry],
  });

  readonly httpDuration = new Histogram({
    name: 'alarina_http_request_duration_seconds',
    help: 'HTTP request duration by method and route template',
    labelNames: ['method', 'route'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly errors = new Counter({
    name: 'alarina_unhandled_errors_total',
    help: 'Unhandled server errors (HTTP 500) by error type',
    labelNames: ['type'] as const,
    registers: [this.registry],
  });

  readonly notifications = new Counter({
    name: 'alarina_notifications_total',
    help: 'Out-of-app nudges closed, by kind and outcome',
    labelNames: ['kind', 'outcome'] as const,
    registers: [this.registry],
  });

  constructor(jobs: JobQueueService, realtime: RealtimeService, prisma: PrismaService) {
    collectDefaultMetrics({ register: this.registry, prefix: 'alarina_' });

    new Gauge({
      name: 'alarina_realtime_connections',
      help: 'Open real-time sockets on this instance',
      registers: [this.registry],
      collect() {
        this.set(realtime.io?.of('/').sockets.size ?? 0);
      },
    });

    new Gauge({
      name: 'alarina_notifications_overdue',
      help: 'Text-alert outbox rows more than 10 minutes past due (the sweep should clear them)',
      registers: [this.registry],
      async collect() {
        try {
          this.set(
            await prisma.notification.count({
              where: { status: 'PENDING', dueAt: { lt: new Date(Date.now() - 10 * 60_000) } },
            }),
          );
        } catch {
          // Database unreachable: readiness reports it.
        }
      },
    });

    new Gauge({
      name: 'alarina_queue_jobs',
      help: 'Background jobs by queue and state',
      labelNames: ['queue', 'state'] as const,
      registers: [this.registry],
      async collect() {
        for (const name of Object.keys(QUEUE) as (keyof typeof QUEUE)[]) {
          try {
            const c = await jobs.queue(name).getJobCounts('waiting', 'active', 'delayed', 'failed');
            for (const [state, n] of Object.entries(c)) this.set({ queue: name, state }, n);
          } catch {
            // Redis unreachable: readiness reports it; leave the last values.
          }
        }
      },
    });
  }

  /** Records one request. `route` must be a template, never the raw URL. */
  observe(method: string, route: string, status: number, seconds: number) {
    this.httpRequests.inc({ method, route, status: String(status) });
    this.httpDuration.observe({ method, route }, seconds);
  }
}
