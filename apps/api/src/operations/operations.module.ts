import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SafetyModule } from '../safety/safety.module';
import { AppealsService } from './appeals.service';
import { FeedbackService } from './feedback.service';
import {
  AppealsAdminController,
  AppealsController,
  FeedbackController,
  PausesController,
  SupportController,
} from './operations.controller';
import { LaunchController } from './launch.controller';
import { LaunchService } from './launch.service';
import { OverviewController } from './overview.controller';
import { PauseGuard, RecentSignInGuard } from './operations.guards';
import { PausesService } from './pauses.service';
import { SupportService } from './support.service';

/** Pilot operations (ADR 0020): pause switches, step-up, support sign-out, appeals, feedback. */
@Global()
@Module({
  imports: [AuthModule, SafetyModule],
  controllers: [
    PausesController,
    SupportController,
    AppealsController,
    AppealsAdminController,
    FeedbackController,
    OverviewController,
    LaunchController,
  ],
  providers: [
    PausesService,
    LaunchService,
    SupportService,
    AppealsService,
    FeedbackService,
    PauseGuard,
    RecentSignInGuard,
  ],
  exports: [PausesService, LaunchService, AppealsService, PauseGuard, RecentSignInGuard],
})
export class OperationsModule {}
