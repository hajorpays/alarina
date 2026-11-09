import { DynamicModule, Module, type Type } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { AppConfig } from './config/env';
import { ConfigModule } from './config/config.module';
import { CryptoModule } from './crypto/crypto.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './audit/audit.module';
import { SmsModule } from './sms/sms.module';
import { AuthModule } from './auth/auth.module';
import { SessionAuthGuard, RolesGuard } from './auth/guards';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health/health.controller';
import { DevController } from './dev/dev.controller';
import { CsrfGuard } from './common/csrf.guard';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    const devToolsEnabled =
      (config.env === 'development' || config.env === 'test') && config.sms.provider === 'mock';
    const controllers: Type[] = [HealthController];
    if (devToolsEnabled) controllers.push(DevController);

    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        LoggerModule.forRoot({
          pinoHttp: {
            level: config.logLevel,
            genReqId: (req: IncomingMessage) => {
              const h = req.headers['x-request-id'];
              return typeof h === 'string' && /^[\w-]{8,64}$/.test(h) ? h : randomUUID();
            },
            // Never log credentials, cookies, OTPs or bodies (CLAUDE.md §10).
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'res.headers["set-cookie"]',
                'req.body',
              ],
              censor: '[redacted]',
            },
            serializers: {
              req: (req: { id: unknown; method: string; url: string }) => ({
                id: req.id,
                method: req.method,
                url: req.url?.split('?')[0],
              }),
            },
            transport:
              config.env === 'development'
                ? { target: 'pino-pretty', options: { singleLine: true } }
                : undefined,
          },
        }),
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
          skipIf: () => config.disableIpThrottle,
        }),
        PrismaModule,
        CryptoModule,
        AuditModule,
        SmsModule,
        AuthModule,
        AdminModule,
      ],
      controllers,
      providers: [
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // Order matters: rate limit → CSRF → authenticate → authorise.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_GUARD, useClass: SessionAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    };
  }
}
