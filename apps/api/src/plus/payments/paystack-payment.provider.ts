import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../common/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import type { CheckoutStart, PaymentProvider, VerifiedPayment } from './payment-provider';

const BASE = 'https://api.paystack.co';

/**
 * Paystack's `x-paystack-signature`: the hex HMAC-SHA512 of the exact request body, keyed with our
 * secret key. Compared in constant time; anything not 128 hex characters is refused first.
 */
export function paystackSignatureValid(raw: Buffer, header: string | undefined, secret: string): boolean {
  if (!header || !/^[0-9a-f]{128}$/i.test(header)) return false;
  const expected = createHmac('sha512', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header, 'hex'));
}

/** Paystack returns metadata as an object, or as a JSON string (or "" when none was sent). */
function metadataOf(v: unknown): Record<string, unknown> {
  if (typeof v === 'object' && v !== null) return v as Record<string, unknown>;
  if (typeof v === 'string' && v.startsWith('{')) {
    try {
      const o: unknown = JSON.parse(v);
      if (typeof o === 'object' && o !== null) return o as Record<string, unknown>;
    } catch {
      /* not ours */
    }
  }
  return {};
}

/**
 * Paystack (ADR 0065 §7): Naira checkout on the web. Transaction initialize returns the hosted
 * payment page; transaction verify, called with our secret key, is the only thing we trust. The
 * secret key and the payer's email never reach a log.
 */
@Injectable()
export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = 'paystack' as const;
  private readonly logger = new Logger(PaystackPaymentProvider.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get secret(): string {
    const s = this.config.plus.paystackSecret;
    if (!s) throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'TRY_AGAIN', 'Payments aren’t available right now. Please try again later.');
    return s;
  }

  async initialize(s: CheckoutStart): Promise<{ url: string | null }> {
    let res: Response;
    try {
      res = await fetch(`${BASE}/transaction/initialize`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.secret}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: s.email,
          amount: String(s.amountKobo),
          currency: 'NGN',
          reference: s.reference,
          callback_url: s.callbackUrl,
          metadata: { userId: s.userId, plan: s.plan },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      this.logger.warn('Paystack initialize could not be reached');
      throw new AppError(HttpStatus.BAD_GATEWAY, 'TRY_AGAIN', 'We couldn’t start the payment. Please try again.');
    }
    const body = (await res.json().catch(() => null)) as { status?: boolean; data?: { authorization_url?: unknown } } | null;
    const url = body?.data?.authorization_url;
    if (!res.ok || body?.status !== true || typeof url !== 'string' || !url.startsWith('https://')) {
      this.logger.warn(`Paystack initialize failed with HTTP ${res.status}`);
      throw new AppError(HttpStatus.BAD_GATEWAY, 'TRY_AGAIN', 'We couldn’t start the payment. Please try again.');
    }
    return { url };
  }

  async verify(reference: string): Promise<VerifiedPayment | null> {
    let res: Response;
    try {
      res = await fetch(`${BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${this.secret}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      this.logger.warn('Paystack verify could not be reached');
      throw new AppError(HttpStatus.BAD_GATEWAY, 'TRY_AGAIN', 'We couldn’t check the payment. Please try again in a moment.');
    }
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) {
      this.logger.warn(`Paystack verify failed with HTTP ${res.status}`);
      throw new AppError(HttpStatus.BAD_GATEWAY, 'TRY_AGAIN', 'We couldn’t check the payment. Please try again in a moment.');
    }
    const body = (await res.json().catch(() => null)) as { status?: boolean; data?: Record<string, unknown> } | null;
    const d = body?.data;
    if (body?.status !== true || !d || d.reference !== reference) return null;
    const meta = metadataOf(d.metadata);
    // `requested_amount` is the product price; `amount` can include a fee the payer covered.
    const amount = typeof d.requested_amount === 'number' ? d.requested_amount : d.amount;
    return {
      reference,
      paid: d.status === 'success',
      amountKobo: typeof amount === 'number' ? amount : 0,
      currency: typeof d.currency === 'string' ? d.currency : '',
      userId: typeof meta.userId === 'string' ? meta.userId : null,
      plan: typeof meta.plan === 'string' ? meta.plan : null,
    };
  }
}
