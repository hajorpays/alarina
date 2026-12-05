import { Module } from '@nestjs/common';
import {
  MatchingPreferencesController,
  ParticipantsController,
  PrivacyController,
  TrustedByController,
  TrustedCircleController,
} from './participants.controller';
import { ParticipantsService } from './participants.service';
import { PhotosService } from './photos.service';
import { TrustedCircleService } from './trusted-circle.service';

@Module({
  controllers: [
    ParticipantsController,
    MatchingPreferencesController,
    PrivacyController,
    TrustedCircleController,
    TrustedByController,
  ],
  providers: [ParticipantsService, TrustedCircleService, PhotosService],
  exports: [ParticipantsService, PhotosService, TrustedCircleService],
})
export class ParticipantsModule {}
