import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { DojahController } from './dojah.controller';
import { DojahIdentityProvider } from './dojah-identity.provider';
import { IDENTITY_PROVIDER } from './identity-provider';
import { MockIdentityProvider } from './mock-identity.provider';
import { VerificationController, VerificationReviewController } from './verification.controller';
import { VerificationService } from './verification.service';

/**
 * The provider comes from config.verification.provider: the development mock, or Dojah (ADR
 * 0047). Adding a provider = implement IdentityVerificationProvider, authenticate its callback,
 * call applyResult (or offer fetchResult), and select it here.
 */
@Global()
@Module({
  controllers: [VerificationController, VerificationReviewController, DojahController],
  providers: [
    VerificationService,
    MockIdentityProvider,
    DojahIdentityProvider,
    {
      provide: IDENTITY_PROVIDER,
      inject: [APP_CONFIG, MockIdentityProvider, DojahIdentityProvider],
      useFactory: (config: AppConfig, mock: MockIdentityProvider, dojah: DojahIdentityProvider) =>
        config.verification.provider === 'dojah' ? dojah : mock,
    },
  ],
  exports: [VerificationService, MockIdentityProvider],
})
export class VerificationModule {}
