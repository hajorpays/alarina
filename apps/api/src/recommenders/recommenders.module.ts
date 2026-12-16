import { Global, Module } from '@nestjs/common';
import { RecommendersAdminController, RecommendersController } from './recommenders.controller';
import { RecommendersService } from './recommenders.service';

/** Team-approved recommenders and their vouches (ADR 0064). Global: circles, recommendations and participants check it. */
@Global()
@Module({
  controllers: [RecommendersController, RecommendersAdminController],
  providers: [RecommendersService],
  exports: [RecommendersService],
})
export class RecommendersModule {}
