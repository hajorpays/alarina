import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { ExpoPushProvider } from './expo-push.provider';
import { MockPushProvider } from './mock-push.provider';
import { PUSH_PROVIDER } from './push-provider';
import { PushDevicesService } from './push-devices.service';
import { FailureLogService } from '../observability/failure-log.service';
import { countingPush } from './counting-push';

/** Selects the push provider from config (ADR 0026). `none` resolves to the mock, never called. */
@Global()
@Module({
  providers: [
    MockPushProvider,
    ExpoPushProvider,
    PushDevicesService,
    {
      provide: PUSH_PROVIDER,
      inject: [APP_CONFIG, MockPushProvider, ExpoPushProvider, FailureLogService],
      // Failed sends are counted for the System page (ADR 0076).
      useFactory: (config: AppConfig, mock: MockPushProvider, expo: ExpoPushProvider, failures: FailureLogService) =>
        countingPush(config.push.provider === 'expo' ? expo : mock, failures),
    },
  ],
  exports: [PUSH_PROVIDER, MockPushProvider, PushDevicesService],
})
export class PushModule {}
