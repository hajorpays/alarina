import {
  DynamicModule,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type Type,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard, EMAIL_SENDS_PER_HOUR, RedisThrottlerStorage, skipUnlessSendsEmail } from './common/throttle';
import { loggablePath } from './common/log-path';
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
import { SessionAuthGuard, RolesGuard, StaffAccountGuard } from './auth/guards';
import { StaffTwoFactorGuard } from './auth/staff-two-factor.guard';
import { AdminModule } from './admin/admin.module';
import { AdminConsoleModule } from './admin-console/admin-console.module';
import { JobsModule } from './jobs/jobs.module';
import { WorkersModule } from './jobs/workers.module';
import { NominationsModule } from './nominations/nominations.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { ConsentModule } from './consent/consent.module';
import { ParticipantsModule } from './participants/participants.module';
import { VerificationModule } from './verification/verification.module';
import { DevVerificationController } from './verification/verification.controller';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { MatchingModule } from './matching/matching.module';
import { IntroductionsModule } from './introductions/introductions.module';
import { CirclesModule } from './circles/circles.module';
import { FriendsModule } from './friends/friends.module';
import { DatePlansModule } from './date-plans/date-plans.module';
import { FriendIntroductionsModule } from './friend-introductions/friend-introductions.module';
import { ConversationsModule } from './conversations/conversations.module';
import { SafetyModule } from './safety/safety.module';
import { HelpModule } from './help/help.module';
import { RecommendersModule } from './recommenders/recommenders.module';
import { PlusModule } from './plus/plus.module';
import { IdentityModule } from './identity/identity.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RealtimeGatewayModule, RealtimeModule } from './realtime/realtime.module';
import { HealthController } from './health/health.controller';
import { AppLinksController } from './app-links/app-links.controller';
import { HttpMetricsMiddleware, ObservabilityModule } from './observability/observability.module';
import { DevController } from './dev/dev.controller';
import { DevEmailController } from './dev/dev-email.controller';
import { DevGoogleController } from './dev/dev-google.controller';
import { EmailModule } from './email/email.module';
import { PushModule } from './push/push.module';
import { CsrfGuard } from './common/csrf.guard';
import { OperationsModule } from './operations/operations.module';
import { PauseGuard, RecentSignInGuard } from './operations/operations.guards';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(HttpMetricsMiddleware).forRoutes('*path');
  }

  static forRoot(config: AppConfig): DynamicModule {
    const throttleStorage = config.env === 'test' ? undefined : new RedisThrottlerStorage(config.redisUrl);
    const devToolsEnabled =
      (config.env === 'development' || config.env === 'test') && config.sms.provider === 'mock';
    const controllers: Type[] = [HealthController, AppLinksController];
    if (devToolsEnabled) controllers.push(DevController);
    if ((config.env === 'development' || config.env === 'test') && config.email.provider === 'mock')
      controllers.push(DevEmailController);
    const mockVerification =
      (config.env === 'development' || config.env === 'test') &&
      config.verification.provider === 'mock';
    if (mockVerification) controllers.push(DevVerificationController);
    if ((config.env === 'development' || config.env === 'test') && config.google.mode === 'mock')
      controllers.push(DevGoogleController);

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
                url: loggablePath(req.url),
              }),
            },
            transport:
              config.env === 'development'
                ? { target: 'pino-pretty', options: { singleLine: true } }
                : undefined,
          },
        }),
        ThrottlerModule.forRoot({
          throttlers: [
            { name: 'default', ttl: 60_000, limit: 120 },
            {
              name: 'emailHour',
              ttl: 3_600_000,
              limit: EMAIL_SENDS_PER_HOUR,
              // A throttler's own skipIf replaces the global one, so repeat the test switch here.
              skipIf: (c) => config.disableIpThrottle || skipUnlessSendsEmail(c),
            },
          ],
          skipIf: () => config.disableIpThrottle,
          // Shared counts in Redis, so limits hold across API instances. Tests keep in-memory counts.
          storage: throttleStorage,
        }),
        PrismaModule,
        CryptoModule,
        AuditModule,
        SmsModule,
        EmailModule,
        PushModule,
        JobsModule,
        RealtimeModule,
        ObservabilityModule,
        NotificationsModule,
        AuthModule,
        AdminModule,
        AdminConsoleModule,
        ConsentModule,
        VerificationModule,
        MatchingModule,
        ConversationsModule,
        NominationsModule,
        ParticipantsModule,
        RecommendationsModule,
        IntroductionsModule,
        CirclesModule,
        FriendsModule,
        DatePlansModule,
        FriendIntroductionsModule,
        SafetyModule,
        HelpModule,
        RecommendersModule,
        PlusModule,
        IdentityModule,
        OperationsModule,
        RealtimeGatewayModule,
        AnalyticsModule,
        MaintenanceModule,
        WorkersModule,
      ],
      controllers,
      providers: [
        ...(throttleStorage ? [{ provide: RedisThrottlerStorage, useValue: throttleStorage }] : []),
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // Order matters: CSRF → authenticate → rate limit (per account once signed in, else per
        // IP) → authorise.
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_GUARD, useClass: SessionAuthGuard },
        { provide: APP_GUARD, useClass: AppThrottlerGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: StaffAccountGuard },
        { provide: APP_GUARD, useClass: StaffTwoFactorGuard },
        { provide: APP_GUARD, useClass: RecentSignInGuard },
        { provide: APP_GUARD, useClass: PauseGuard },
      ],
    };
  }
}
