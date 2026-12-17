import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import type { CheckoutStart, PaymentProvider, VerifiedPayment } from './payment-provider';

/**
 * DEVELOPMENT MOCK — never takes money. Checkout "pays" at once, so Plus is granted straight away
 * (as source MOCK). Refused in staging and production, where env.ts also refuses
 * PAYMENT_PROVIDER=mock with the paywall on.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  private readonly started = new Map<string, CheckoutStart>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private guard(): void {
    if (this.config.env === 'production' || this.config.env === 'staging') {
      throw new Error('The mock payment provider is for development and tests only.');
    }
  }

  initialize(start: CheckoutStart): Promise<{ url: string | null }> {
    this.guard();
    this.started.set(start.reference, start);
    return Promise.resolve({ url: null });
  }

  verify(reference: string): Promise<VerifiedPayment | null> {
    this.guard();
    const s = this.started.get(reference);
    return Promise.resolve(
      s ? { reference, paid: true, amountKobo: s.amountKobo, currency: 'NGN', userId: s.userId, plan: s.plan } : null,
    );
  }
}
