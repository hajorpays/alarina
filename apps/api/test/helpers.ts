import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE } from '@alarina/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadConfig } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { MockSmsProvider } from '../src/sms/mock-sms.provider';

export interface TestContext {
  app: NestExpressApplication;
  prisma: PrismaService;
  sms: MockSmsProvider;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const config = loadConfig();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app, config);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    sms: app.get(MockSmsProvider),
    http: () => request(app.getHttpServer()),
  };
}

/** Clears mutable tables. audit_logs is append-only by design and is left in place. */
export async function resetDb(ctx: TestContext): Promise<void> {
  await ctx.prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "sessions", "user_roles", "consent_records", "otp_challenges", "users", "feature_flags" CASCADE',
  );
  ctx.sms.clear();
}

export const H = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE };

export function codeFrom(ctx: TestContext, e164: string): string {
  const msg = ctx.sms.latestFor(e164);
  const m = msg?.body.match(/\b(\d{6})\b/);
  if (!m?.[1]) throw new Error(`No OTP in mock outbox for ${e164}`);
  return m[1];
}

/** Full sign-in (registering if needed). Returns the session cookie header. */
export async function signIn(ctx: TestContext, phone: string, e164: string): Promise<string> {
  await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone }).expect(202);
  const res = await ctx
    .http()
    .post('/api/v1/auth/otp/verify')
    .set(H)
    .send({ phone, code: codeFrom(ctx, e164), acceptTerms: true, confirmAdult: true })
    .expect(200);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0];
  if (!cookie) throw new Error('No session cookie set');
  return cookie.split(';')[0]!;
}
