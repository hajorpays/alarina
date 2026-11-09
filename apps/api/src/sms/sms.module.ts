import { Global, Module } from '@nestjs/common';
import { MockSmsProvider } from './mock-sms.provider';
import { SMS_PROVIDER } from './sms-provider';

/**
 * Only the mock is available until a real provider (Termii — ADR 0008) is configured.
 * Adding a provider = implement SmsProvider and select it here from config.sms.provider.
 */
@Global()
@Module({
  providers: [MockSmsProvider, { provide: SMS_PROVIDER, useExisting: MockSmsProvider }],
  exports: [SMS_PROVIDER, MockSmsProvider],
})
export class SmsModule {}
