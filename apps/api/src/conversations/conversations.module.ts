import { Global, Module } from '@nestjs/common';
import { CheckInsService } from './check-ins.service';
import { ConversationsService } from './conversations.service';

/** Conversation lifecycle is used by introductions, safety and privacy; global like matching. */
@Global()
@Module({ providers: [ConversationsService, CheckInsService], exports: [ConversationsService, CheckInsService] })
export class ConversationsModule {}
