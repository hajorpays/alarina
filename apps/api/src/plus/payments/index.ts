import type { Provider } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import { MockPaymentProvider } from './mock-payment.provider';
import { PAYMENT_PROVIDER } from './payment-provider';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaystackPaymentProvider } from './paystack-payment.provider';

/** Registered by PlusModule. PAYMENT_PROVIDER picks Paystack or the development mock from config. */
export const paymentControllers = [PaymentsController];
export const paymentProviders: Provider[] = [
  MockPaymentProvider,
  PaystackPaymentProvider,
  PaymentsService,
  {
    provide: PAYMENT_PROVIDER,
    useFactory: (config: AppConfig, mock: MockPaymentProvider, paystack: PaystackPaymentProvider) =>
      config.plus.provider === 'paystack' ? paystack : mock,
    inject: [APP_CONFIG, MockPaymentProvider, PaystackPaymentProvider],
  },
];
