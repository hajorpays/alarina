import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PostHogView, SentryView, SystemView } from '@alarina/shared';
import { Roles } from '../auth/decorators';
import { ExternalMonitorsService } from './external-monitors.service';
import { SystemViewService } from './system-view.service';

/**
 * The System page (ADR 0076): whether each part of the service is up, past downtime, failures by
 * hour, and Sentry and PostHog at a glance. States, codes and counts only; nothing about members.
 */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin/system')
export class SystemController {
  constructor(
    private readonly system: SystemViewService,
    private readonly external: ExternalMonitorsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Uptime, incidents, failures, queues and providers.' })
  view(): Promise<SystemView> {
    return this.system.view();
  }

  @Get('sentry')
  @ApiOperation({ summary: 'Open Sentry issues for the app and API (read-only token).' })
  sentry(): Promise<SentryView> {
    return this.external.sentry();
  }

  @Get('posthog')
  @ApiOperation({ summary: 'Whether PostHog is receiving app usage (counts only).' })
  posthog(): Promise<PostHogView> {
    return this.external.posthog();
  }
}
