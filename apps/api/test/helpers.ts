import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request, { type Test as Req } from 'supertest';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE, isAdminRole, normalizeEmail } from '@alarina/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadConfig } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { MockSmsProvider } from '../src/sms/mock-sms.provider';
import { MockEmailProvider } from '../src/email/mock-email.provider';
import { fakeJpeg } from './jpeg-fixtures';

export interface TestContext {
  app: NestExpressApplication;
  prisma: PrismaService;
  sms: MockSmsProvider;
  email: MockEmailProvider;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const config = loadConfig();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false, rawBody: true });
  configureApp(app, config);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    sms: app.get(MockSmsProvider),
    email: app.get(MockEmailProvider),
    http: () => request(app.getHttpServer()),
  };
}

/** Clears mutable tables. audit_logs is append-only by design and is left in place. */
export async function resetDb(ctx: TestContext): Promise<void> {
  // Work a timed-out test left running can still hold row locks; a deadlock here is retried.
  for (let attempt = 1; ; attempt++) {
    try {
      await truncateAll(ctx);
      break;
    } catch (e) {
      if (attempt >= 5 || !String((e as Error).message).includes('40P01')) throw e;
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
  ctx.sms.clear();
  ctx.email.clear();
}

async function truncateAll(ctx: TestContext): Promise<void> {
  await ctx.prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "privacy_requests", "reports", "safety_incidents", "messages", "conversation_members", "conversations", "blocks", "disclosure_events", "introduction_facilitators", "introduction_parties", "introduction_proposals", "match_candidates", "network_referrals", "recommendations", "verification_records", "trust_invites", "trusted_circle", "matchmaking_pool_settings", "disclosure_permissions", "participant_preferences", "relationship_intentions", "participant_profiles", "contact_suppressions", "invitations", "nominations", "sessions", "user_roles", "consent_records", "otp_challenges", "pending_google_sign_ins", "users", "feature_flags" CASCADE',
  );
}

export const H = { [CLIENT_HEADER]: CLIENT_HEADER_VALUE };

export function codeFrom(ctx: TestContext, e164: string): string {
  const msg = ctx.sms.latestFor(e164);
  const m = msg?.body.match(/\b(\d{6})\b/);
  if (!m?.[1]) throw new Error(`No OTP in mock outbox for ${e164}`);
  return m[1];
}

/** The latest sign-in code emailed to an address by the mock provider (ADR 0023). */
export function emailCodeFrom(ctx: TestContext, email: string): string {
  const msg = ctx.email.latestFor(normalizeEmail(email) ?? email.trim().toLowerCase());
  const m = msg?.text.match(/\b(\d{6})\b/);
  if (!m?.[1]) throw new Error(`No code in mock email outbox for ${email}`);
  return m[1];
}

/** Full sign-in with an email code (registering if needed). Returns the session cookie. */
export async function signInByEmail(ctx: TestContext, email: string, opts: { face?: boolean } = {}): Promise<string> {
  await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email }).expect(202);
  const res = await ctx
    .http()
    .post('/api/v1/auth/otp/verify')
    .set(H)
    .send({ email, code: emailCodeFrom(ctx, email), acceptTerms: true, confirmAdult: true })
    .expect(200);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0];
  if (!cookie) throw new Error('No session cookie set');
  const session = cookie.split(';')[0]!;
  if (opts.face !== false) await giveFace(ctx, session);
  return session;
}

/**
 * Everyone has a photo (ADR 0069), and the app asks for it before anything else: test accounts
 * get one on first sign-in too, unless a suite is about having none (`face: false`).
 */
export async function giveFace(ctx: TestContext, cookie: string): Promise<void> {
  const me = await ctx.http().get('/api/v1/auth/me').set(H).set('Cookie', cookie).expect(200);
  // Staff use the web dashboard only and never appear to members (ADR 0054).
  if (me.body.hasPhoto || (me.body.roles as string[]).some(isAdminRole)) return;
  await ctx.http().put('/api/v1/participants/me/photo').set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg()).expect(200);
}

/** Full sign-in (registering if needed). Returns the session cookie header. */
export async function signIn(ctx: TestContext, phone: string, e164: string, opts: { face?: boolean } = {}): Promise<string> {
  await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone }).expect(202);
  const res = await ctx
    .http()
    .post('/api/v1/auth/otp/verify')
    .set(H)
    .send({ phone, code: codeFrom(ctx, e164), acceptTerms: true, confirmAdult: true })
    .expect(200);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0];
  if (!cookie) throw new Error('No session cookie set');
  const session = cookie.split(';')[0]!;
  if (opts.face !== false) await giveFace(ctx, session);
  return session;
}

/** Signs in and sets a preferred name (matchmaker onboarding). */
export async function signInNamed(
  ctx: TestContext,
  phone: string,
  e164: string,
  preferredName: string,
  opts: { face?: boolean } = {},
): Promise<string> {
  const cookie = await signIn(ctx, phone, e164, opts);
  await ctx
    .http()
    .patch('/api/v1/auth/me')
    .set(H)
    .set('Cookie', cookie)
    .send({ preferredName })
    .expect(200);
  return cookie;
}

export function tokenFromLink(link: string): string {
  const t = link.split('/i/')[1];
  if (!t) throw new Error(`Not an invitation link: ${link}`);
  return t;
}

// â”€â”€â”€ Participation helpers (fictional data) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function dobForAge(age: number, now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - 10); // safely past this year's birthday
  return d.toISOString().slice(0, 10);
}

export const COMPLETE_PREFS = {
  ageMin: 27,
  ageMax: 38,
  partnerAreas: ['LEKKI_AJAH', 'IKOYI_VI_ISLAND'],
  hasChildren: false,
  wantsChildren: 'YES',
  smoking: 'NEVER',
  drinking: 'SOCIALLY',
  relocation: 'MAYBE',
  familyInvolvement: 'SOME',
  intercultural: 'YES',
  dealBreakers: ['PARTNER_SMOKES'],
  interests: ['READING', 'TRAVEL', 'COOKING'],
};

export function api(ctx: TestContext, cookie: string) {
  const with_ = (r: Req): Req => r.set(H).set('Cookie', cookie);
  return {
    get: (path: string) => with_(ctx.http().get(`/api/v1${path}`)),
    post: (path: string, body: object = {}) => with_(ctx.http().post(`/api/v1${path}`)).send(body),
    patch: (path: string, body: object) => with_(ctx.http().patch(`/api/v1${path}`)).send(body),
    put: (path: string, body: object) => with_(ctx.http().put(`/api/v1${path}`)).send(body),
    del: (path: string, body?: object) => (body ? with_(ctx.http().delete(`/api/v1${path}`)).send(body) : with_(ctx.http().delete(`/api/v1${path}`))),
  };
}

export const START = { consentParticipation: true, consentPreferenceProcessing: true, relationshipStatus: 'SINGLE' };

export async function onboard(ctx: TestContext, cookie: string) {
  const a = api(ctx, cookie);
  await a.post('/participants/me/start', START).expect(200);
  await a
    .patch('/participants/me/basics', { dateOfBirth: dobForAge(31), area: 'YABA_SURULERE' })
    .expect(200);
  await a
    .put('/participants/me/intention', {
      intention: 'SERIOUS_RELATIONSHIP',
      openToMarriage: true,
      marriageTimeline: 'WITHIN_2_4_YEARS',
      availableToMeet: true,
    })
    .expect(200);
  await a.patch('/participants/me/preferences', COMPLETE_PREFS).expect(200);
  // ADR 0038: AA meets anyone, so suites about other rules aren't affected by genotype.
  await a.put('/participants/me/genotype', { genotype: 'AA', consent: true }).expect(200);
}

/** MyAlÃ¡rinÃ  Plus for one person (ADR 0065), as a staff grant: for suites that use Plus routes. */
export async function givePlus(ctx: TestContext, userId: string): Promise<void> {
  const externalRef = `test-plus:${userId}`;
  await ctx.prisma.entitlement.upsert({
    where: { externalRef },
    create: { userId, source: 'STAFF', startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 30 * 86_400_000), externalRef },
    update: {},
  });
}
