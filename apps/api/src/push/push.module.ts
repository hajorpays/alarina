import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { ExpoPushProvider } from './expo-push.provider';
import { MockPushProvider } from './mock-push.provider';
import { PUSH_PROVIDER } from './push-provider';
import { PushDevicesService } from './push-devices.service';

/** Selects the push provider from config (ADR 0026). `none` resolves to the mock, never called. */
@Global()
@Module({
  providers: [
    MockPushProvider,
    ExpoPushProvider,
    PushDevicesService,
    {
      provide: PUSH_PROVIDER,
      inject: [APP_CONFIG, MockPushProvider, ExpoPushProvider],
      useFactory: (config: AppConfig, mock: MockPushProvider, expo: ExpoPushProvider) =>
        config.push.provider === 'expo' ? expo : mock,
    },
  ],
  exports: [PUSH_PROVIDER, MockPushProvider, PushDevicesService],
})
export class PushModule {}
