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
import { FaceCheckService } from '../safety/face-check.service';

@Module({
  controllers: [
    ParticipantsController,
    MatchingPreferencesController,
    PrivacyController,
    TrustedCircleController,
    TrustedByController,
  ],
  providers: [ParticipantsService, TrustedCircleService, PhotosService, FaceCheckService],
  exports: [ParticipantsService, PhotosService, TrustedCircleService, FaceCheckService],
})
export class ParticipantsModule {}
