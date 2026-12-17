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

/** MyAlárinà Plus (ADR 0065). Global: Discover, interests, passes and matching ask it. */
@Global()
@Module({
  imports: [CirclesModule],
  controllers: [PlusController, PlusExtrasController, ...paymentControllers],
  providers: [PlusService, ReferralsService, PlusSettingsService, AudienceService, PlusStatsService, DailyBestFitService, ...paymentProviders],
  exports: [PlusService, ReferralsService, PlusSettingsService, AudienceService, PlusStatsService],
})
export class PlusModule {}
