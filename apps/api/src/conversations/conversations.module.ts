import { Global, Module } from '@nestjs/common';
import { ChatActionsService } from './chat-actions.service';
import { CheckInsService } from './check-ins.service';
import { ConversationsService } from './conversations.service';

/** Conversation lifecycle is used by introductions, safety and privacy; global like matching. */
@Global()
@Module({
  providers: [ConversationsService, CheckInsService, ChatActionsService],
  exports: [ConversationsService, CheckInsService, ChatActionsService],
})
export class ConversationsModule {}
