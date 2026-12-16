import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { CLIENT_HEADER } from '@alarina/shared';
import type { AppConfig } from './config/env';
import { RealtimeIoAdapter, REALTIME_REDIS } from './realtime/realtime.adapter';

/** Applies security middleware and global pipes. Shared by main.ts and integration tests. */
export function configureApp(app: NestExpressApplication, config: AppConfig): INestApplication {
  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.disable('x-powered-by');
  // `same-site`, not helmet's `same-origin`: the member app on the web (app.<domain>) shows member
  // photos straight from the API (api.<domain>) with the session cookie. Other sites stay blocked.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  // Nothing the API returns is cached by phones, browsers or proxies: it's all private.
  app.use((_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.enableCors({
    origin: config.webOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', CLIENT_HEADER, 'X-Request-Id'],
  });
  app.setGlobalPrefix('api/v1');
  app.useBodyParser('json', { limit: '100kb' });
  // Member photo uploads only (ADR 0027): a raw JPEG body, checked and re-validated server-side.
  app.useBodyParser('raw', { type: 'image/jpeg', limit: '3mb' });
  // Chat videos and voice notes (ADR 0052): checked, measured and stripped of metadata server-side.
  app.useBodyParser('raw', { type: ['video/mp4', 'video/quicktime'], limit: '16mb' });
  app.useBodyParser('raw', { type: ['audio/mp4', 'audio/m4a', 'audio/x-m4a'], limit: '4mb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      // Do not echo submitted values back in validation errors.
      validationError: { target: false, value: false },
    }),
  );
  app.useWebSocketAdapter(new RealtimeIoAdapter(app, config, app.get(REALTIME_REDIS)));
  app.enableShutdownHooks();

  // API docs only on a developer's machine: on staging they'd hand pen testers (and anyone) a map
  // of every route.
  if (config.env === 'development') {
    const doc = new DocumentBuilder()
      .setTitle('MyAlárinà API')
      .setDescription('Private, friend-powered matchmaking — v1')
      .setVersion('1.0')
      .addCookieAuth('alarina_session')
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  }
  return app;
}
