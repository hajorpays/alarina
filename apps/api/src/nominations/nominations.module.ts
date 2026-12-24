import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GuestNominationsController } from './guest-nominations.controller';
import { GuestNominationsService } from './guest-nominations.service';
import { InvitationDeliveryService } from './invitation-delivery.service';
import { InvitationsService } from './invitations.service';
import { InvitationsController, NominationsController, SignedInInvitationsController } from './nominations.controller';
import { NominationsService } from './nominations.service';

@Module({
  imports: [AuthModule],
  controllers: [NominationsController, InvitationsController, SignedInInvitationsController, GuestNominationsController],
  providers: [
    NominationsService,
    InvitationsService,
    InvitationDeliveryService,
    GuestNominationsService,
  ],
  exports: [InvitationDeliveryService, NominationsService],
})
export class NominationsModule {}
