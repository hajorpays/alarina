import { Module } from '@nestjs/common';
import { NominationsModule } from '../nominations/nominations.module';
import { ParticipantsModule } from '../participants/participants.module';
import { CircleEmailInvitesService } from './circle-email-invites.service';
import { CircleLinksService } from './circle-links.service';
import { CompanionService } from './companion.service';
import { CirclesController, DiscoverController } from './circles.controller';
import { CirclesService } from './circles.service';

/** Circles, passes, "Interested" and Spotlights (ADR 0031). */
@Module({
  imports: [ParticipantsModule, NominationsModule],
  controllers: [CirclesController, DiscoverController],
  providers: [CirclesService, CircleEmailInvitesService, CircleLinksService, CompanionService],
  exports: [CirclesService],
})
export class CirclesModule {}
