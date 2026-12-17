import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PlusSource } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PLUS_PLANS, type PlusCheckoutResponse, type PlusPlan, type PlusStatus } from '@alarina/shared';
import { AppError } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import { CryptoService } from '../../crypto/crypto.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PLAN_DAYS, PlusService } from '../plus.service';
import { PAYMENT_PROVIDER, REFERENCE_PATTERN, type PaymentProvider } from './payment-provider';

const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The parts of a RevenueCat webhook event we read. Everything else is ignored. */
export interface RevenueCatEvent {
  type?: unknown;
  app_user_id?: unknown;
  original_app_user_id?: unknown;
  store?: unknown;
  product_id?: unknown;
  transaction_id?: unknown;
  purchased_at_ms?: unknown;
  expiration_at_ms?: unknown;
  cancel_reason?: unknown;
  /** PRODUCTION or SANDBOX (store test purchases). */
  environment?: unknown;
}

const NOT_PAID = () => new AppError(HttpStatus.CONFLICT, 'TRY_AGAIN', 'We couldn’t confirm that payment yet. If you paid, try again in a moment.');

/**
 * Buying MyAlárinà Plus (ADR 0065 §7). Web: Paystack one-off periods, verified with our secret key
 * (from the app's return, or Paystack's signed webhook naming the reference, as in ADR 0047).
 * Phone: Apple and Google subscriptions reported by RevenueCat's authenticated webhook. Every
 * grant goes through `PlusService.grant`, idempotent on the reference or store transaction.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly plus: PlusService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private price(plan: string): number | null {
    return (PLUS_PLANS as readonly string[]).includes(plan) ? (this.config.plus.prices[plan as PlusPlan] ?? null) : null;
  }

  async checkout(userId: string, plan: PlusPlan, requestId?: string): Promise<PlusCheckoutResponse> {
    const amount = this.price(plan);
    if (!amount) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'That plan isn’t available right now.');
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailEncrypted: true } });
    if (!user?.emailEncrypted) {
      throw new AppError(HttpStatus.CONFLICT, 'NO_EMAIL', 'Add an email address to your account first, so we can send your receipt.');
    }
    const reference = `plus_${randomBytes(12).toString('hex')}`;
    const { url } = await this.provider.initialize({
      reference,
      email: this.crypto.decrypt(user.emailEncrypted),
      amountKobo: amount,
      // Paystack adds ?trxref=…&reference=… itself; the app also remembers the reference.
      callbackUrl: `${this.config.webBaseUrl}/plus`,
      userId,
      plan,
    });
    // The development mock has nothing to pay: grant now, as the real flow would after paying.
    if (url === null) await this.verify(userId, reference, requestId);
    return { url, reference };
  }

  /** The app came back from paying: look it up with our key and grant. Idempotent. */
  async verify(userId: string, reference: string, requestId?: string): Promise<PlusStatus> {
    if (!REFERENCE_PATTERN.test(reference)) throw NOT_PAID();
    const done = await this.prisma.entitlement.findUnique({ where: { externalRef: reference }, select: { userId: true } });
    if (done) {
      if (done.userId !== userId) throw NOT_PAID();
      return this.plus.status(userId);
    }
    const granted = await this.collect(reference, requestId, userId);
    if (granted !== userId) throw NOT_PAID();
    return this.plus.status(userId);
  }

  /** Paystack's signed webhook named a reference: fetch it with our key and grant. Never throws for "not ours". */
  async paystackWebhook(reference: string, requestId?: string): Promise<void> {
    if (!REFERENCE_PATTERN.test(reference)) return;
    if (await this.prisma.entitlement.findUnique({ where: { externalRef: reference }, select: { id: true } })) return;
    await this.collect(reference, requestId);
  }

  /**
   * Looks a payment up with the provider and grants the period it bought. Returns the user it was
   * granted to, or null when it isn't a successful, correctly priced Naira payment for one of ours.
   */
  private async collect(reference: string, requestId?: string, onlyFor?: string): Promise<string | null> {
    const p = await this.provider.verify(reference);
    if (!p?.paid || p.reference !== reference || p.currency !== 'NGN' || !p.userId || !UUID.test(p.userId) || !p.plan) return null;
    // From the app, only the payer's own request grants it; the webhook grants to whoever paid.
    if (onlyFor && p.userId !== onlyFor) return null;
    const price = this.price(p.plan);
    if (!price || p.amountKobo < price) return null;
    const user = await this.prisma.user.findUnique({ where: { id: p.userId }, select: { id: true, deletedAt: true } });
    if (!user || user.deletedAt) return null;
    const plan = p.plan as PlusPlan;
    const source: PlusSource = this.provider.name === 'mock' ? 'MOCK' : 'PAYSTACK';
    const startsAt = await this.periodStart(user.id, reference);
    await this.plus.grant({ userId: user.id, source, plan, startsAt, endsAt: new Date(startsAt.getTime() + PLAN_DAYS[plan] * DAY), externalRef: reference }, requestId);
    return user.id;
  }

  /**
   * A new period starts now, or when the Plus they already have ends (buying again extends it).
   * This reference itself is left out, so a verify racing its own webhook can't extend twice.
   */
  private async periodStart(userId: string, reference: string, now = new Date()): Promise<Date> {
    // Periods bought back to back chain end to start, so the latest end is when the new one starts.
    const last = await this.prisma.entitlement.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'CANCELLED'] }, endsAt: { gt: now }, externalRef: { not: reference } },
      orderBy: { endsAt: 'desc' },
      select: { endsAt: true },
    });
    return last ? last.endsAt : now;
  }

  /**
   * RevenueCat (Apple and Google subscriptions). `app_user_id` is our user id: the app logs in to
   * RevenueCat with it. Anonymous ids and other stores are ignored. Idempotent on the transaction.
   */
  async revenueCat(e: RevenueCatEvent, requestId?: string): Promise<void> {
    const type = typeof e.type === 'string' ? e.type : '';
    const userId = [e.app_user_id, e.original_app_user_id].find((v): v is string => typeof v === 'string' && UUID.test(v));
    const tx = typeof e.transaction_id === 'string' && e.transaction_id.length > 0 && e.transaction_id.length <= 180 ? e.transaction_id : null;
    if (!userId || !tx) return;
    // Store test purchases never grant real Plus in production, except to Apple's review account (ADR 0060).
    if (e.environment === 'SANDBOX' && this.config.env === 'production') {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { reviewDemo: true } });
      if (!u?.reviewDemo) return;
    }
    const externalRef = `rc:${tx}`;

    if (type === 'CANCELLATION') {
      const row = await this.prisma.entitlement.findUnique({ where: { externalRef }, select: { userId: true } });
      if (row?.userId !== userId) return;
      // CUSTOMER_SUPPORT is how RevenueCat reports a refund: Plus ends now. Otherwise it runs to the end.
      await this.plus.endByRef(externalRef, e.cancel_reason === 'CUSTOMER_SUPPORT' ? 'REVOKED' : 'CANCELLED', requestId);
      return;
    }
    if (!['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION'].includes(type)) return; // EXPIRATION, BILLING_ISSUE, …

    const source: PlusSource | null = e.store === 'APP_STORE' || e.store === 'MAC_APP_STORE' ? 'APP_STORE' : e.store === 'PLAY_STORE' ? 'PLAY_STORE' : null;
    const endsMs = typeof e.expiration_at_ms === 'number' ? e.expiration_at_ms : NaN;
    if (!source || !Number.isFinite(endsMs) || endsMs <= Date.now()) return;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, deletedAt: true } });
    if (!user || user.deletedAt) return;
    const startMs = typeof e.purchased_at_ms === 'number' && e.purchased_at_ms < endsMs ? e.purchased_at_ms : Date.now();
    const plan = typeof e.product_id === 'string' ? e.product_id.slice(0, 80) : null;
    await this.plus.grant({ userId, source, plan, startsAt: new Date(startMs), endsAt: new Date(endsMs), externalRef }, requestId);
    if (type === 'UNCANCELLATION') {
      // They turned auto-renew back on: no longer "won't renew". A refund (REVOKED) stays revoked.
      await this.prisma.entitlement.updateMany({ where: { externalRef, userId, status: 'CANCELLED' }, data: { status: 'ACTIVE' } });
    }
  }
}
