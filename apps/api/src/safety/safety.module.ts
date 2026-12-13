import { Module } from '@nestjs/common';
import { IntroductionsModule } from '../introductions/introductions.module';
import { ParticipantsModule } from '../participants/participants.module';
import { PrivacyService } from '../privacy/privacy.service';
import { ReportsService } from './reports.service';
import { SafetyReviewService } from './safety-review.service';
import {
  ConversationsController,
  PrivacyAdminController,
  PrivacyRightsController,
  ReportsController,
  SafetyAdminController,
} from './safety.controller';

/** Phase 6: messaging endpoints, reports, the safety console and privacy rights (ADR 0016). */
import { AppleTokensService } from '../auth/apple/apple-tokens.service';

@Module({
  imports: [IntroductionsModule, ParticipantsModule],
  controllers: [
    ConversationsController,
    ReportsController,
    PrivacyRightsController,
    SafetyAdminController,
    PrivacyAdminController,
  ],
  providers: [ReportsService, SafetyReviewService, PrivacyService, AppleTokensService],
  exports: [SafetyReviewService],
})
export class SafetyModule {}
