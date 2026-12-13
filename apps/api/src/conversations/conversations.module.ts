import { Global, Module } from '@nestjs/common';
import { ChatActionsService } from './chat-actions.service';
import { CheckInsService } from './check-ins.service';
import { ConversationsService } from './conversations.service';
import { PhotoScreenService } from '../safety/photo-screen.service';

/** Conversation lifecycle is used by introductions, safety and privacy; global like matching. */
@Global()
@Module({
  providers: [ConversationsService, CheckInsService, ChatActionsService, PhotoScreenService],
  exports: [ConversationsService, CheckInsService, ChatActionsService, PhotoScreenService],
})
export class ConversationsModule {}
