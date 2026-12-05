import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ParticipantsModule } from '../participants/participants.module';
import { GuestRecommendationsController } from './guest-recommendations.controller';
import { GuestRecommendationsService } from './guest-recommendations.service';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [AuthModule, ParticipantsModule],
  controllers: [RecommendationsController, GuestRecommendationsController],
  providers: [RecommendationsService, GuestRecommendationsService],
})
export class RecommendationsModule {}
