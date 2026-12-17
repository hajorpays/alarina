import { Body, Controller, Headers, HttpCode, HttpStatus, Inject, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { PlusCheckoutResponse, PlusStatus } from '@alarina/shared';
import { CurrentAuth, ExternalCallback, Public } from '../../auth/decorators';
import { AppError } from '../../common/app-error';
import { requestIdOf, type AppRequest, type AuthContext } from '../../common/request-context';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import { PlusCheckoutDto, PlusVerifyDto } from './dto';
import { paystackSignatureValid } from './paystack-payment.provider';
import { PaymentsService } from './payments.service';

/** Same-length digests, so the comparison takes the same time whatever was sent. */
function sameSecret(given: string | undefined, secret: string): boolean {
  if (!given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}

/** Buying MyAlárinà Plus (ADR 0065 §7). Webhooks are public, authenticated by signature or secret. */
@ApiTags('plus')
@Controller('plus')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start a web purchase (Paystack). Returns the page to pay on; the development mock grants at once.' })
  checkout(@CurrentAuth() auth: AuthContext, @Body() dto: PlusCheckoutDto, @Req() req: AppRequest): Promise<PlusCheckoutResponse> {
    return this.payments.checkout(auth.userId, dto.plan, requestIdOf(req));
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'After paying: we check the payment with Paystack ourselves and grant Plus. Safe to repeat.' })
  verify(@CurrentAuth() auth: AuthContext, @Body() dto: PlusVerifyDto, @Req() req: AppRequest): Promise<PlusStatus> {
    return this.payments.verify(auth.userId, dto.reference, requestIdOf(req));
  }

  /** Paystack → us. The body only names a reference; we fetch the payment with our key (ADR 0047 pattern). */
  @Public()
  @ExternalCallback()
  @SkipThrottle()
  @ApiExcludeEndpoint()
  @Post('webhooks/paystack')
  @HttpCode(HttpStatus.OK)
  async paystack(@Req() req: RawBodyRequest<Request> & AppRequest, @Headers('x-paystack-signature') signature: string | undefined): Promise<{ ok: true }> {
    const secret = this.config.plus.paystackSecret;
    if (this.config.plus.provider !== 'paystack' || !secret) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
    if (!req.rawBody || !paystackSignatureValid(req.rawBody, signature, secret)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Invalid signature.');
    }
    const body: unknown = req.body;
    const b = typeof body === 'object' && body !== null ? (body as { event?: unknown; data?: { reference?: unknown } }) : {};
    if (b.event === 'charge.success' && typeof b.data?.reference === 'string') {
      await this.payments.paystackWebhook(b.data.reference, requestIdOf(req));
    }
    return { ok: true };
  }

  /** RevenueCat → us. Its Authorization header is set (in RevenueCat) to REVENUECAT_WEBHOOK_SECRET. */
  @Public()
  @ExternalCallback()
  @SkipThrottle()
  @ApiExcludeEndpoint()
  @Post('webhooks/revenuecat')
  @HttpCode(HttpStatus.OK)
  async revenueCat(@Req() req: AppRequest, @Headers('authorization') authorization: string | undefined): Promise<{ ok: true }> {
    const secret = this.config.plus.revenueCatSecret;
    if (!secret) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
    if (!sameSecret(authorization, secret) && !sameSecret(authorization, `Bearer ${secret}`)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Invalid authorization.');
    }
    const body: unknown = req.body;
    const event = typeof body === 'object' && body !== null ? (body as { event?: unknown }).event : undefined;
    if (typeof event === 'object' && event !== null) await this.payments.revenueCat(event, requestIdOf(req));
    return { ok: true };
  }
}
