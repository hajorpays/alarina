import { Module } from '@nestjs/common';
import { NominationsModule } from '../nominations/nominations.module';
import { ParticipantsModule } from '../participants/participants.module';
import { CircleEmailInvitesService } from './circle-email-invites.service';
import { CircleLinksService } from './circle-links.service';
import { CompanionService } from './companion.service';
import { CirclesController, DiscoverController } from './circles.controller';
import { CirclesService } from './circles.service';
import { ProfileDraftsService } from './profile-drafts.service';
import { SetUpsController } from './set-ups.controller';
import { SisterCirclesService } from './sister-circles.service';

/** Circles, passes, "Interested" and Spotlights (ADR 0031); friends' profiles set up by coordinators (ADR 0055). */
@Module({
  imports: [ParticipantsModule, NominationsModule],
  controllers: [CirclesController, DiscoverController, SetUpsController],
  providers: [CirclesService, CircleEmailInvitesService, CircleLinksService, CompanionService, ProfileDraftsService, SisterCirclesService],
  exports: [CirclesService, ProfileDraftsService],
})
export class CirclesModule {}
