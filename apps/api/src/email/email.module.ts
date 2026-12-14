import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { BrevoApiEmailProvider } from './brevo-api.provider';
import { BrevoSmtpEmailProvider } from './brevo-smtp.provider';
import { EMAIL_PROVIDER } from './email-provider';
import { MockEmailProvider } from './mock-email.provider';

/** Selects the email provider from config (ADR 0022). The mock is refused in staging/production. */
@Global()
@Module({
  providers: [
    MockEmailProvider,
    BrevoSmtpEmailProvider,
    BrevoApiEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [APP_CONFIG, MockEmailProvider, BrevoSmtpEmailProvider, BrevoApiEmailProvider],
      useFactory: (config: AppConfig, mock: MockEmailProvider, smtp: BrevoSmtpEmailProvider, api: BrevoApiEmailProvider) =>
        config.email.provider === 'brevo' ? smtp : config.email.provider === 'brevo-api' ? api : mock,
    },
  ],
  exports: [EMAIL_PROVIDER, MockEmailProvider],
})
export class EmailModule {}
