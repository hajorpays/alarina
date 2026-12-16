import { probeAsStranger } from './bola-probe';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { MockIdentityProvider } from '../src/verification/mock-identity.provider';
import { VerificationService } from '../src/verification/verification.service';
import {
  api,
  createTestApp,
  dobForAge,
  H,
  onboard,
  resetDb,
  signIn,
  signInNamed,
  type TestContext,
} from './helpers';

// All numbers and people fictional.
const B = { phone: '0803 400 0001', e164: '+2348034000001', name: 'Bimpe' };
const D = { phone: '0803 400 0002', e164: '+2348034000002', name: 'Dapo' };
const M = { phone: '0803 400 0003', e164: '+2348034000003', name: 'Morayo' };
const R = { phone: '0803 400 0004', e164: '+2348034000004', name: 'Rotimi' };
const X = { phone: '0803 400 0005', e164: '+2348034000005', name: 'Xola' };

const CONSENT = { consent: true };

async function userId(ctx: TestContext, name: string): Promise<string> {
  return (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: name } })).id;
}

async function grantReviewer(ctx: TestContext, name: string) {
  await ctx.prisma.userRole.create({
    data: { userId: await userId(ctx, name), role: 'VERIFICATION_REVIEWER' },
  });
}

/** Signs in, onboards and starts a mock verification. */
async function startVerified(
  ctx: TestContext,
  who: typeof B,
  outcome = 'MATCH',
  documentRef?: string,
) {
  const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
  await onboard(ctx, cookie);
  const a = api(ctx, cookie);
  await a.post('/verification/start', CONSENT).expect(200);
  const res = await a
    .post('/dev/verification/simulate', { outcome, ...(documentRef ? { documentRef } : {}) })
    .expect(200);
  return { cookie, a, view: res.body as { status: string } };
}

// The stranger probe at the end of some scenarios sends a few thousand requests.
jest.setTimeout(600_000);

describe('Trust framework (Phase 4)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  describe('identity verification', () => {
    it('needs participation, a date of birth and explicit consent', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      const status = await a.get('/verification/status').expect(200);
      expect(status.body).toMatchObject({ status: 'NOT_STARTED', canStart: false, mock: true });

      const early = await a.post('/verification/start', CONSENT).expect(409);
      expect(early.body.code).toBe('VERIFICATION_NOT_AVAILABLE');

      await onboard(ctx, await signIn(ctx, B.phone, B.e164));
      await a.post('/verification/start', {}).expect(400);
      await a.post('/verification/start', { consent: 'yes' }).expect(400);
      expect(await ctx.prisma.verificationRecord.count()).toBe(0);
    });

    it('verifies on a clear provider match and stores no document data', async () => {
      const { a, view } = await startVerified(ctx, B, 'MATCH', 'NIN-12345678901');
      expect(view).toMatchObject({ status: 'VERIFIED', selfieVerified: true });

      const consents = (await a.get('/privacy/consents').expect(200)).body as {
        type: string;
        status: string;
      }[];
      expect(
        consents.some((c) => c.type === 'IDENTITY_VERIFICATION' && c.status === 'GRANTED'),
      ).toBe(true);

      const row = await ctx.prisma.verificationRecord.findFirstOrThrow();
      expect(row.status).toBe('VERIFIED');
      expect(row.dobMatches).toBe(true);
      const stored = JSON.stringify(row);
      expect(stored).not.toContain('12345678901');
      expect(stored).not.toContain(dobForAge(31));
      const audit = await ctx.prisma.auditLog.findMany({
        where: { action: { startsWith: 'verification.' } },
        select: { metadata: true },
      });
      expect(JSON.stringify(audit)).not.toContain('12345678901');

      const me = await a.get('/participants/me').expect(200);
      expect(me.body.verificationStatus).toBe('VERIFIED');
      expect(me.body.indicators).toEqual([
        'PHONE_VERIFIED',
        'IDENTITY_VERIFIED',
        'SELFIE_VERIFIED',
        'INTENTION_CONFIRMED',
      ]);
      expect(me.body.pool.blockers.join(' ')).not.toMatch(/identity/i);
    });

    it('sends a date-of-birth mismatch to review and locks the date of birth meanwhile', async () => {
      const { a, view } = await startVerified(ctx, B, 'DOB_MISMATCH');
      expect(view.status).toBe('REQUIRES_REVIEW');
      // The person is told it is under review, not why.
      expect(JSON.stringify(view)).not.toMatch(/date of birth|mismatch|duplicate/i);
      const row = await ctx.prisma.verificationRecord.findFirstOrThrow();
      expect(row).toMatchObject({ reviewReason: 'DOB_MISMATCH', dobMatches: false });

      const me = await a.get('/participants/me').expect(200);
      expect(me.body.pool.blockers).toContain('Your identity verification is being reviewed.');
      expect(me.body.indicators).not.toContain('IDENTITY_VERIFIED');

      const locked = await a
        .patch('/participants/me/basics', { dateOfBirth: dobForAge(29) })
        .expect(409);
      expect(locked.body.code).toBe('DOB_LOCKED');
      await a
        .patch('/participants/me/basics', { dateOfBirth: dobForAge(31), area: 'IKORODU' })
        .expect(200);
      const again = await a.post('/verification/start', CONSENT).expect(409);
      expect(again.body.code).toBe('VERIFICATION_IN_PROGRESS');
    });

    it('never verifies or suspends automatically when the ID shows someone under 18', async () => {
      const { a, view } = await startVerified(ctx, B, 'UNDER_18');
      expect(view.status).toBe('REQUIRES_REVIEW');
      expect((await ctx.prisma.verificationRecord.findFirstOrThrow()).reviewReason).toBe(
        'UNDER_18_ON_DOCUMENT',
      );
      const me = await a.get('/auth/me').expect(200);
      expect(me.body.status ?? 'ACTIVE').toBe('ACTIVE');
    });

    it('lets people retry a failed check, up to the attempt limit', async () => {
      const { a, view } = await startVerified(ctx, B, 'NO_MATCH');
      expect(view.status).toBe('FAILED');
      await a.post('/verification/start', CONSENT).expect(200);
      await a.post('/dev/verification/simulate', { outcome: 'NO_MATCH' }).expect(200);
      // Starting again while pending replaces the unfinished attempt.
      await a.post('/verification/start', CONSENT).expect(200);
      const status = await a.get('/verification/status').expect(200);
      expect(status.body).toMatchObject({ status: 'PENDING', attemptsRemaining: 0 });
      await a.post('/dev/verification/simulate', { outcome: 'NO_MATCH' }).expect(200);
      const limited = await a.post('/verification/start', CONSENT).expect(429);
      expect(limited.body.code).toBe('VERIFICATION_LIMIT');
    });

    it('does not count or pretend an attempt the provider could not start', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      await onboard(ctx, cookie);
      const a = api(ctx, cookie);
      ctx.app.get(MockIdentityProvider).simulateFailureOnce();
      const res = await a.post('/verification/start', CONSENT).expect(503);
      expect(res.body.code).toBe('VERIFICATION_NOT_AVAILABLE');
      const status = await a.get('/verification/status').expect(200);
      expect(status.body.status).not.toBe('PENDING');
      expect(status.body.attemptsRemaining).toBe(3);
      await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(404);
    });

    it('applies each provider result once', async () => {
      const { a } = await startVerified(ctx, B, 'NO_MATCH');
      const row = await ctx.prisma.verificationRecord.findFirstOrThrow();
      await ctx.app.get(VerificationService).applyResult({
        providerRef: row.providerRef,
        outcome: 'MATCH',
        documentDateOfBirth: dobForAge(31),
        documentNumber: 'NIN-LATE',
        selfieMatched: true,
        resultCode: 'LATE',
      });
      expect((await a.get('/verification/status').expect(200)).body.status).toBe('FAILED');
      await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(404);
    });

    it('flags the same document on a second account for review', async () => {
      await startVerified(ctx, B, 'MATCH', 'NIN-SHARED-1');
      const { view } = await startVerified(ctx, D, 'MATCH', 'NIN-SHARED-1');
      expect(view.status).toBe('REQUIRES_REVIEW');
      const dRow = await ctx.prisma.verificationRecord.findFirstOrThrow({
        where: { userId: await userId(ctx, D.name) },
      });
      expect(dRow.reviewReason).toBe('DUPLICATE_IDENTITY');
    });

    it('expires verification after its validity and on leaving matchmaking', async () => {
      const { a } = await startVerified(ctx, B);
      await ctx.prisma.verificationRecord.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect((await a.get('/verification/status').expect(200)).body.status).toBe('EXPIRED');
      const result = await ctx.app.get(MaintenanceService).run();
      expect(result.verificationsExpired).toBe(1);

      await a.post('/verification/start', CONSENT).expect(200);
      await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
      await a.post('/participants/me/withdraw').expect(200);
      const rows = await ctx.prisma.verificationRecord.findMany();
      expect(rows.every((r) => r.status === 'EXPIRED')).toBe(true);
      const active = await ctx.prisma.consentRecord.count({
        where: { type: 'IDENTITY_VERIFICATION', withdrawnAt: null },
      });
      expect(active).toBe(0);
    });

    it('keeps the development simulator behind sign-in', async () => {
      await ctx
        .http()
        .post('/api/v1/dev/verification/simulate')
        .set(H)
        .send({ outcome: 'MATCH' })
        .expect(401);
    });
  });

  describe('verification review', () => {
    it('is limited to VERIFICATION_REVIEWER, even for super-admins', async () => {
      const r = api(ctx, await signInNamed(ctx, R.phone, R.e164, R.name));
      await r.get('/admin/verifications').expect(403);
      await ctx.prisma.userRole.create({
        data: { userId: await userId(ctx, R.name), role: 'SUPER_ADMIN' },
      });
      await r.get('/admin/verifications').expect(403);
      await grantReviewer(ctx, R.name);
      await r.get('/admin/verifications').expect(200);
    });

    it('shows pseudonymous cases and records audited decisions', async () => {
      await startVerified(ctx, B, 'MATCH', 'NIN-SHARED-2');
      await startVerified(ctx, D, 'MATCH', 'NIN-SHARED-2');
      const r = api(ctx, await signInNamed(ctx, R.phone, R.e164, R.name));
      await grantReviewer(ctx, R.name);

      const queue = await r.get('/admin/verifications').expect(200);
      expect(queue.body).toHaveLength(1);
      const c = queue.body[0];
      expect(c.reason).toBe('DUPLICATE_IDENTITY');
      expect(c.duplicateOf).toHaveLength(1);
      const text = JSON.stringify(queue.body);
      expect(text).not.toMatch(/Dapo|Bimpe|2348034|NIN-SHARED|YABA|SERIOUS/);
      expect(text).not.toContain(dobForAge(31));

      await r.post(`/admin/verifications/${c.id}/decision`, { reason: 'BAD' }).expect(400);
      const decided = await r
        .post(`/admin/verifications/${c.id}/decision`, { reason: 'DUPLICATE_CONFIRMED' })
        .expect(200);
      expect(decided.body).toMatchObject({ status: 'FAILED', decision: 'REJECTED' });
      await r
        .post(`/admin/verifications/${c.id}/decision`, { reason: 'DOCUMENT_CONFIRMED' })
        .expect(404);
      expect((await r.get('/admin/verifications').expect(200)).body).toEqual([]);
      const history = await r.get('/admin/verifications?scope=DECIDED').expect(200);
      expect(history.body).toHaveLength(1);

      const actions = (
        await ctx.prisma.auditLog.findMany({
          where: { actorUserId: await userId(ctx, R.name) },
          select: { action: true },
        })
      ).map((x) => x.action);
      expect(actions).toEqual(
        expect.arrayContaining(['admin.verification_queue_viewed', 'admin.verification_decided']),
      );
    });

    it('approval verifies the person; reviewers cannot decide their own case', async () => {
      const { a } = await startVerified(ctx, B, 'DOB_MISMATCH');
      await grantReviewer(ctx, B.name);
      const own = (await a.get('/admin/verifications').expect(200)).body[0];
      const self = await a
        .post(`/admin/verifications/${own.id}/decision`, { reason: 'DOCUMENT_CONFIRMED' })
        .expect(403);
      expect(self.body.code).toBe('SELF_REVIEW');
      // While B holds a staff role, B's account is staff-only (ADR 0040); B goes back to being a member.
      await ctx.prisma.userRole.deleteMany({ where: { userId: await userId(ctx, B.name), role: 'VERIFICATION_REVIEWER' } });

      const r = api(ctx, await signInNamed(ctx, R.phone, R.e164, R.name));
      await grantReviewer(ctx, R.name);
      await r
        .post(`/admin/verifications/${own.id}/decision`, { reason: 'MINOR_DISCREPANCY' })
        .expect(200);
      const status = await a.get('/verification/status').expect(200);
      expect(status.body).toMatchObject({ status: 'VERIFIED' });
      expect(status.body.validUntil).not.toBeNull();
    });
  });

  describe('being considered for introductions', () => {
    let ctx2: TestContext;
    beforeAll(async () => {
      process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
      ctx2 = await createTestApp();
    });
    afterAll(async () => {
      process.env.MATCHING_ALLOWED_PAIRINGS = '';
      await ctx2.app.close();
    });

    it('happens only once verified, active, opted in and available', async () => {
      await resetDb(ctx2);
      const cookie = await signInNamed(ctx2, B.phone, B.e164, B.name);
      await onboard(ctx2, cookie);
      const a = api(ctx2, cookie);
      await a
        .patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' })
        .expect(200);
      await a.post('/participants/me/activate').expect(200);
      const pool = await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
      expect(pool.body.considered).toBe(false);
      expect(pool.body.blockers).toEqual([
        "Verify your identity — everyone is verified before they're introduced.",
      ]);

      await a.post('/verification/start', { consent: true }).expect(200);
      await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
      const after = await a.get('/matching/preferences').expect(200);
      expect(after.body).toMatchObject({ considered: true, blockers: [] });

      await a.post('/matching/preferences', { action: 'PAUSE', pauseDays: 7 }).expect(200);
      expect((await a.get('/matching/preferences').expect(200)).body.considered).toBe(false);
    });
  });

  describe('recommendations', () => {
    /** B (participant) adds `who` to their trusted circle; returns the matchmaker's api and grant id. */
    async function trust(bCookie: string, who: typeof M, permission = 'RECOMMENDER') {
      const created = await api(ctx, bCookie)
        .post('/trusted-circle/invites', { permission })
        .expect(201);
      const token = (created.body.link as string).split('/t/')[1]!;
      const m = api(ctx, await signInNamed(ctx, who.phone, who.e164, who.name));
      await m.post('/trusted-by/invites/accept', { token }).expect(200);
      const list = await m.get('/trusted-by').expect(200);
      return { m, trustId: list.body[0].id as string };
    }

    async function participant() {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      await onboard(ctx, cookie);
      return { cookie, b: api(ctx, cookie) };
    }

    const NOTE = 'Kind, steady and the most loyal friend I have.';

    it('can only come from someone in the person’s trusted circle', async () => {
      const { cookie } = await participant();
      const { trustId } = await trust(cookie, M);
      const x = api(ctx, await signInNamed(ctx, X.phone, X.e164, X.name));
      await x.post('/recommendations', { trustId, relationship: 'FRIEND' }).expect(404);
      await x
        .post('/recommendations', {
          trustId: '00000000-0000-4000-8000-000000000000',
          relationship: 'FRIEND',
        })
        .expect(404);
      expect(await ctx.prisma.recommendation.count()).toBe(0);
    });

    it('lets the recommender stay unnamed to the person, while MyAlárinà keeps the author', async () => {
      const { cookie, b } = await participant();
      const { m, trustId } = await trust(cookie, M);
      await m
        .post('/recommendations', {
          trustId,
          relationship: 'COLLEAGUE',
          note: NOTE,
          hideMyName: true,
        })
        .expect(201);
      const received = await b.get('/recommendations/me').expect(200);
      expect(received.body).toEqual([
        expect.objectContaining({ recommenderName: null, relationship: 'COLLEAGUE', note: NOTE }),
      ]);
      expect(JSON.stringify(received.body)).not.toContain(M.name);
      // The person's own data export follows the same rule.
      const exported = await b.get('/privacy/export').expect(200);
      expect(JSON.stringify(exported.body.recommendationsAboutYou)).not.toContain(M.name);
      const row = await ctx.prisma.recommendation.findFirstOrThrow({
        include: { recommender: { select: { preferredName: true } } },
      });
      expect(row).toMatchObject({ hideRecommender: true, recommender: { preferredName: M.name } });
    });

    it('needs the person’s acceptance before it counts, and never reveals the author', async () => {
      const { cookie, b } = await participant();
      const { m, trustId } = await trust(cookie, M);
      const sent = await m
        .post('/recommendations', {
          trustId,
          relationship: 'COLLEAGUE',
          acquaintance: 'THREE_TO_10_YEARS',
          note: `  ${NOTE}  `,
        })
        .expect(201);
      expect(sent.body.status).toBe('SENT');
      const row = await ctx.prisma.recommendation.findFirstOrThrow();
      expect(row.noteEncrypted).not.toContain('loyal');

      let me = await b.get('/participants/me').expect(200);
      expect(me.body.indicators).not.toContain('FRIEND_RECOMMENDED');
      const received = await b.get('/recommendations/me').expect(200);
      expect(received.body).toEqual([
        expect.objectContaining({
          recommenderName: M.name,
          relationship: 'COLLEAGUE',
          note: NOTE,
          status: 'PENDING',
        }),
      ]);

      // M is not the person recommended (and has no participation of their own).
      await m.post(`/recommendations/${row.id}/accept`, { shareNote: true }).expect(409);
      await b.post(`/recommendations/${row.id}/accept`, { shareNote: false }).expect(200);
      me = await b.get('/participants/me').expect(200);
      expect(me.body.indicators).toContain('FRIEND_RECOMMENDED');
      const consents = (await b.get('/privacy/consents').expect(200)).body as { type: string }[];
      expect(consents.map((c) => c.type)).toContain('RECOMMENDATION_DISCLOSURE');

      let preview = await b.get('/privacy/disclosure-preview').expect(200);
      expect(preview.body.anonymousPreview[0].value).toContain('Friend recommended');
      expect(preview.body.afterMutualApproval).toContainEqual({
        label: 'Recommendation',
        value: 'From a colleague, known 3–10 years',
      });
      expect(JSON.stringify(preview.body)).not.toContain(M.name);

      await b.patch(`/recommendations/${row.id}`, { shareNote: true }).expect(200);
      preview = await b.get('/privacy/disclosure-preview').expect(200);
      expect(JSON.stringify(preview.body.afterMutualApproval)).toContain('most loyal friend');
      expect(JSON.stringify(preview.body.anonymousPreview)).not.toContain('loyal');

      await b.patch('/privacy/disclosure-permissions', { RECOMMENDATIONS: 'HIDDEN' }).expect(200);
      preview = await b.get('/privacy/disclosure-preview').expect(200);
      expect(JSON.stringify(preview.body)).not.toMatch(/recommend|loyal/i);

      const given = await m.get('/trusted-by').expect(200);
      expect(given.body[0].recommendation).toMatchObject({ status: 'RESPONDED' });
      // A stranger with every id in this world gets nothing (OWASP API1, ADR 0050).
      expect(await probeAsStranger(ctx)).toMatchObject({ hits: [], unchecked: [] });
    });

    it('declining looks the same to the author as accepting, and deletes the note', async () => {
      const { cookie, b } = await participant();
      const one = await trust(cookie, M);
      const two = await trust(cookie, X);
      await one.m
        .post('/recommendations', { trustId: one.trustId, relationship: 'FRIEND', note: NOTE })
        .expect(201);
      await two.m
        .post('/recommendations', { trustId: two.trustId, relationship: 'FAMILY', note: NOTE })
        .expect(201);
      const [r1, r2] = (await b.get('/recommendations/me').expect(200)).body as {
        id: string;
        recommenderName: string;
      }[];
      const mine = r1!.recommenderName === M.name ? r1! : r2!;
      const theirs = mine === r1 ? r2! : r1!;
      await b.post(`/recommendations/${mine.id}/accept`, { shareNote: false }).expect(200);
      await b.post(`/recommendations/${theirs.id}/decline`).expect(200);

      const declined = await ctx.prisma.recommendation.findUniqueOrThrow({
        where: { id: theirs.id },
      });
      expect(declined.noteEncrypted).toBeNull();
      const s1 = (await one.m.get('/trusted-by').expect(200)).body[0].recommendation;
      const s2 = (await two.m.get('/trusted-by').expect(200)).body[0].recommendation;
      expect(s1.status).toBe('RESPONDED');
      expect(s2.status).toBe('RESPONDED');
      const again1 = await one.m
        .post('/recommendations', { trustId: one.trustId, relationship: 'FRIEND' })
        .expect(409);
      const again2 = await two.m
        .post('/recommendations', { trustId: two.trustId, relationship: 'FRIEND' })
        .expect(409);
      expect(again1.body).toEqual(again2.body);
    });

    it('the author can withdraw it, and only the author', async () => {
      const { cookie, b } = await participant();
      const { m, trustId } = await trust(cookie, M);
      const sent = await m
        .post('/recommendations', { trustId, relationship: 'FRIEND', note: NOTE })
        .expect(201);
      // B is the subject, not the author; X is an unrelated participant.
      await b.post(`/recommendations/${sent.body.id}/revoke`).expect(404);
      const xCookie = await signInNamed(ctx, X.phone, X.e164, X.name);
      await onboard(ctx, xCookie);
      const x = api(ctx, xCookie);
      await x.post(`/recommendations/${sent.body.id}/revoke`).expect(404);
      await x.post(`/recommendations/${sent.body.id}/decline`).expect(404);
      await x.post(`/recommendations/${sent.body.id}/accept`, { shareNote: true }).expect(404);
      await x.patch(`/recommendations/${sent.body.id}`, { shareNote: true }).expect(404);

      const revoked = await m.post(`/recommendations/${sent.body.id}/revoke`).expect(200);
      expect(revoked.body.status).toBe('WITHDRAWN');
      expect((await ctx.prisma.recommendation.findFirstOrThrow()).noteEncrypted).toBeNull();
      expect((await b.get('/recommendations/me').expect(200)).body).toEqual([]);
      await m.post('/recommendations', { trustId, relationship: 'FRIEND' }).expect(201);
    });

    it('stops when the person removes the friend from their circle or leaves matchmaking', async () => {
      const { cookie, b } = await participant();
      const { m, trustId } = await trust(cookie, M);
      await m.post('/recommendations', { trustId, relationship: 'FRIEND' }).expect(201);
      await b.del(`/trusted-circle/${trustId}`).expect(204);
      await m
        .post(`/recommendations/${(await ctx.prisma.recommendation.findFirstOrThrow()).id}/revoke`)
        .expect(200);
      await m.post('/recommendations', { trustId, relationship: 'FRIEND' }).expect(404);

      await b.post('/participants/me/withdraw').expect(200);
      expect(await ctx.prisma.recommendation.count()).toBe(0);
    });
  });
});
