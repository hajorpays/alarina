import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { BrevoEmailProvider } from './brevo-email.provider';
import { EMAIL_PROVIDER } from './email-provider';
import { MockEmailProvider } from './mock-email.provider';

/** Selects the email provider from config (ADR 0022). The mock is refused in staging/production. */
@Global()
@Module({
  providers: [
    MockEmailProvider,
    BrevoEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [APP_CONFIG, MockEmailProvider, BrevoEmailProvider],
      useFactory: (config: AppConfig, mock: MockEmailProvider, brevo: BrevoEmailProvider) =>
        config.email.provider === 'brevo' ? brevo : mock,
    },
  ],
  exports: [EMAIL_PROVIDER, MockEmailProvider],
})
export class EmailModule {}
