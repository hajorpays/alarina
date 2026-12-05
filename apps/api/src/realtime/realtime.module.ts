import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { REALTIME_REDIS } from './realtime.adapter';
import { RealtimeController } from './realtime.controller';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeService } from './realtime.service';

/**
 * RealtimeService is global so that sessions, introductions, safety and privacy can signal after
 * their transactions commit, without importing the gateway (which itself needs SessionService).
 */
@Global()
@Module({
  providers: [RealtimeService, { provide: REALTIME_REDIS, useValue: {} }],
  exports: [RealtimeService, REALTIME_REDIS],
})
export class RealtimeModule {}

@Module({
  imports: [AuthModule],
  controllers: [RealtimeController],
  providers: [RealtimeGateway],
})
export class RealtimeGatewayModule {}
