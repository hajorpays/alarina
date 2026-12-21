import { Global, Module } from '@nestjs/common';
import { CirclesModule } from '../circles/circles.module';
import { AudienceService } from './audience.service';
import { DailyBestFitService } from './daily-best-fit.service';
import { paymentControllers, paymentProviders } from './payments';
import { PlusExtrasController } from './plus-extras.controller';
import { PlusSettingsService } from './plus-settings.service';
import { PlusStatsService } from './plus-stats.service';
import { PlusController } from './plus.controller';
import { PlusService } from './plus.service';
import { ReferralsService } from './referrals.service';
import { InviteBonusService } from './invite-bonus.service';
import { InviteController } from './invite.controller';

/** MyAlárinà Plus (ADR 0065). Global: Discover, interests, passes and matching ask it. */
@Global()
@Module({
  imports: [CirclesModule],
  controllers: [PlusController, PlusExtrasController, InviteController, ...paymentControllers],
  providers: [PlusService, ReferralsService, InviteBonusService, PlusSettingsService, AudienceService, PlusStatsService, DailyBestFitService, ...paymentProviders],
  exports: [PlusService, ReferralsService, InviteBonusService, PlusSettingsService, AudienceService, PlusStatsService],
})
export class PlusModule {}
