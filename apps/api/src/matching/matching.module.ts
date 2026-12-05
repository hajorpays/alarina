import { Global, Module } from '@nestjs/common';
import { MatchingService } from './matching.service';

/** The matching engine runtime, shared by participants, introductions, admin and workers. */
@Global()
@Module({ providers: [MatchingService], exports: [MatchingService] })
export class MatchingModule {}
