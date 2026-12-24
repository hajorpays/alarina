import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { loadConfig } from './config/env';
import { startSentry } from './observability/sentry';

async function main(): Promise<void> {
  // Local convenience only; deployed environments inject real environment variables.
  if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
  // Fails fast (without printing secret values) if configuration is invalid.
  const config = loadConfig();
  // Crash reports (ADR 0075), before anything else runs, when SENTRY_DSN is set.
  startSentry();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    bufferLogs: true,
    // Signed webhooks (ADR 0047) are checked against the exact bytes received.
    rawBody: true,
  });
  configureApp(app, config);
  await app.listen(config.port);
}

void main();
