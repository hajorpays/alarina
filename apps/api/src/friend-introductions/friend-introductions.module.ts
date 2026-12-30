import { Global, Module } from '@nestjs/common';
import { FriendIntroductionsController } from './friend-introductions.controller';
import { FriendIntroductionsService } from './friend-introductions.service';

/** Introduce a Friend (ADR 0080). Global so the workers can sweep it. */
@Global()
@Module({
  controllers: [FriendIntroductionsController],
  providers: [FriendIntroductionsService],
  exports: [FriendIntroductionsService],
})
export class FriendIntroductionsModule {}
