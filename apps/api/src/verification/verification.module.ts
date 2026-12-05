import { Global, Module } from '@nestjs/common';
import { IDENTITY_PROVIDER } from './identity-provider';
import { MockIdentityProvider } from './mock-identity.provider';
import { VerificationController, VerificationReviewController } from './verification.controller';
import { VerificationService } from './verification.service';

/**
 * Only the mock is available until a Smile ID account is approved (ADR 0008). Adding a provider
 * = implement IdentityVerificationProvider, authenticate its callback, call applyResult, and
 * select it here from config.verification.provider.
 */
@Global()
@Module({
  controllers: [VerificationController, VerificationReviewController],
  providers: [
    VerificationService,
    MockIdentityProvider,
    { provide: IDENTITY_PROVIDER, useExisting: MockIdentityProvider },
  ],
  exports: [VerificationService, MockIdentityProvider],
})
export class VerificationModule {}
