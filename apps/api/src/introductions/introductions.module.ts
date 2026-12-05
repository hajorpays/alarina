import { Module } from '@nestjs/common';
import { CirclesModule } from '../circles/circles.module';
import { ParticipantsModule } from '../participants/participants.module';
import {
  BlocksController,
  IntroductionsController,
  ReferralsController,
  SuggestionsController,
} from './introductions.controller';
import { IntroductionsService } from './introductions.service';
import { ReferralsService } from './referrals.service';
import { SuggestionsService } from './suggestions.service';

@Module({
  imports: [ParticipantsModule, CirclesModule],
  controllers: [
    IntroductionsController,
    BlocksController,
    SuggestionsController,
    ReferralsController,
  ],
  providers: [IntroductionsService, SuggestionsService, ReferralsService],
  exports: [IntroductionsService],
})
export class IntroductionsModule {}
