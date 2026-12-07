import { APP_CONFIG, type AppConfig } from '../config/env';
import {
  Body,
  Controller,
  Get,
  Inject,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { VerificationCase, VerificationStarted, VerificationView } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { MockIdentityProvider } from './mock-identity.provider';
import {
  ReviewDecisionDto,
  ReviewQueueQueryDto,
  SimulateVerificationDto,
  StartVerificationDto,
} from './dto';
import { VerificationService } from './verification.service';

/** The caller's own identity verification. */
@ApiTags('verification')
@Controller('verification')
export class VerificationController {
  constructor(
    private readonly verification: VerificationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('status')
  status(@CurrentAuth() auth: AuthContext): Promise<VerificationView> {
    return this.verification.view(auth.userId);
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Start identity verification (NIN + selfie on the provider page), with consent.',
  })
  async start(
    @CurrentAuth() auth: AuthContext,
    // Validated by the DTO (consent must be literally true).
    @Body() _dto: StartVerificationDto,
    @Req() req: AppRequest,
  ): Promise<VerificationStarted> {
    const started = await this.verification.start(auth.userId, requestIdOf(req));
    // A provider page served by this API (ADR 0047) is made absolute with our own configured
    // address (the web proxies /api), never the request's Host header, which the caller controls.
    if (started.redirectUrl?.startsWith('/')) {
      started.redirectUrl = `${this.config.webBaseUrl}${started.redirectUrl}`;
    }
    return started;
  }
}

/**
 * Reviewer queue. VERIFICATION_REVIEWER only — not SUPER_ADMIN by default (least privilege).
 * Cases are pseudonymous; evidence stays in the provider's portal.
 */
@ApiTags('admin')
@Roles('VERIFICATION_REVIEWER')
@Controller('admin/verifications')
export class VerificationReviewController {
  constructor(private readonly verification: VerificationService) {}

  @Get()
  queue(
    @CurrentAuth() auth: AuthContext,
    @Query() q: ReviewQueueQueryDto,
    @Req() req: AppRequest,
  ): Promise<VerificationCase[]> {
    return this.verification.queue(auth.userId, q.scope ?? 'OPEN', requestIdOf(req));
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewDecisionDto,
    @Req() req: AppRequest,
  ): Promise<VerificationCase> {
    return this.verification.decide(auth.userId, id, dto.reason, requestIdOf(req));
  }
}

/**
 * DEVELOPMENT ONLY — registered solely in development/test with the mock provider (AppModule).
 * A signed-in developer chooses what the mock "returns" for their own pending attempt.
 * Nothing is verified for real.
 */
@ApiTags('dev')
@Controller('dev/verification')
export class DevVerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly mock: MockIdentityProvider,
  ) {}

  @Post('simulate')
  @HttpCode(HttpStatus.OK)
  async simulate(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SimulateVerificationDto,
    @Req() req: AppRequest,
  ): Promise<VerificationView> {
    const { providerRef, declaredDob } = await this.verification.pendingMockFor(auth.userId);
    await this.verification.applyResult(
      this.mock.simulate(
        providerRef,
        declaredDob,
        dto.outcome,
        dto.documentRef ?? `MOCK-${auth.userId}`,
      ),
      requestIdOf(req),
    );
    return this.verification.view(auth.userId);
  }
}
