import { MaintenanceService } from '../src/maintenance/maintenance.service';
import {
  api,
  codeFrom,
  createTestApp,
  dobForAge,
  H,
  onboard,
  resetDb,
  signInNamed,
  START,
  type TestContext,
} from './helpers';

// All numbers and people fictional.
const B = { phone: '0803 300 0001', e164: '+2348033000001', name: 'Bisi' };
const D = { phone: '0803 300 0002', e164: '+2348033000002', name: 'Dayo' };
const M = { phone: '0803 300 0003', e164: '+2348033000003', name: 'Mide' };
const N = { phone: '0803 300 0004', e164: '+2348033000004', name: 'Nkem' };

const DAY = 86_400_000;

describe('Private participation (Phase 3)', () => {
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

  describe('joining and consent', () => {
    it('has no profile until the person joins, and joining needs both separate consents', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const a = api(ctx, cookie);
      const before = await a.get('/participants/me').expect(200);
      expect(before.body.status).toBe('NOT_STARTED');
      // Their photo is kept (ADR 0069), but no matchmaking profile: no answers, never activated.
      expect(await ctx.prisma.participantProfile.count({ where: { OR: [{ preferences: { isNot: null } }, { activatedAt: { not: null } }] } })).toBe(0);

      await a.post('/participants/me/start', { consentParticipation: true }).expect(400);
      await a
        .post('/participants/me/start', {
          consentParticipation: true,
          consentPreferenceProcessing: false,
        })
        .expect(400);
      // Their photo is kept (ADR 0069), but no matchmaking profile: no answers, never activated.
      expect(await ctx.prisma.participantProfile.count({ where: { OR: [{ preferences: { isNot: null } }, { activatedAt: { not: null } }] } })).toBe(0);

      const res = await a.post('/participants/me/start', START).expect(200);
      expect(res.body.status).toBe('ONBOARDING');
      expect(res.body.missing).toEqual(['basics', 'intention', 'partner', 'lifestyle']);
      const consents = await a.get('/privacy/consents').expect(200);
      const types = (consents.body as { type: string; status: string }[])
        .filter((c) => c.status === 'GRANTED')
        .map((c) => c.type)
        .sort();
      expect(types).toEqual([
        'ACCOUNT_REGISTRATION',
        'MATCHMAKING_PARTICIPATION',
        'PREFERENCE_PROCESSING',
        // Given with their photo, which everyone adds first (ADR 0069).
        'PROFILE_PHOTO_DISCLOSURE',
      ]);
      // Joining is not activation and does not grant the participant role.
      const me = await a.get('/auth/me').expect(200);
      expect(me.body.roles).toEqual(['MATCHMAKER']);
    });

    it('refuses onboarding answers before joining', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      const res = await a.patch('/participants/me/basics', { area: 'IKORODU' }).expect(409);
      expect(res.body.code).toBe('PARTICIPATION_NOT_STARTED');
    });

    it('blocks under-18s and impossible dates', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      const young = await a
        .patch('/participants/me/basics', { dateOfBirth: dobForAge(17) })
        .expect(422);
      expect(young.body.code).toBe('UNDER_18');
      await a.patch('/participants/me/basics', { dateOfBirth: '1995-02-30' }).expect(422);
      await a.patch('/participants/me/basics', { dateOfBirth: '30/01/1995' }).expect(400);
    });

    it('takes a location anywhere in Nigeria: a state, with an optional city (ADR 0021)', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);

      // A city implies its state.
      const ph = await a.patch('/participants/me/basics', { area: 'PORT_HARCOURT' }).expect(200);
      expect(ph.body).toMatchObject({ state: 'RIVERS', area: 'PORT_HARCOURT' });

      // A state on its own = elsewhere in that state, and clears the old city.
      const kano = await a
        .patch('/participants/me/basics', { dateOfBirth: dobForAge(29), state: 'KANO', area: null })
        .expect(200);
      expect(kano.body).toMatchObject({ state: 'KANO', area: null });
      expect(kano.body.missing).not.toContain('basics' as never);

      // A city must belong to the state given; unknown values are refused.
      await a
        .patch('/participants/me/basics', { state: 'LAGOS', area: 'ABUJA_CENTRAL' })
        .expect(422);
      await a.patch('/participants/me/basics', { state: 'ATLANTIS' }).expect(400);
      await a.patch('/participants/me/basics', { area: 'NOWHERE' }).expect(400);

      // Partner preferences: states, plus cities that narrow only their own state.
      const prefs = await a
        .patch('/participants/me/preferences', {
          partnerStates: ['LAGOS', 'OGUN'],
          partnerAreas: ['LEKKI_AJAH'],
        })
        .expect(200);
      expect(prefs.body.preferences).toMatchObject({
        partnerStates: ['LAGOS', 'OGUN'],
        partnerAreas: ['LEKKI_AJAH'],
      });
      await a.patch('/participants/me/preferences', { partnerStates: ['MARS'] }).expect(400);
    });

    it('stores date of birth encrypted and keeps it out of the audit log', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      const dob = dobForAge(30);
      await a.patch('/participants/me/basics', { dateOfBirth: dob }).expect(200);
      const row = await ctx.prisma.participantProfile.findFirstOrThrow();
      expect(row.dateOfBirthEncrypted).not.toContain(dob);
      const logs = await ctx.prisma.auditLog.findMany({
        where: { action: 'participant.basics_updated' },
      });
      expect(logs.length).toBeGreaterThan(0);
      expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain(dob);
    });
  });

  describe('gender and introduction preference (ADR 0002)', () => {
    it('is not offered while no pairings are configured', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      const res = await a.post('/participants/me/start', START).expect(200);
      expect(res.body.matchingDetailsEnabled).toBe(false);
      expect(res.body.missing).not.toContain('matchingDetails');
      const refused = await a
        .patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' })
        .expect(422);
      expect(refused.body.code).toBe('MATCHING_DETAILS_UNAVAILABLE');
      const pool = await a.get('/matching/preferences').expect(200);
      expect(pool.body.blockers).toContain("Meeting open singles hasn't started yet.");
    });

    describe('with pairings configured', () => {
      let ctx2: TestContext;
      beforeAll(async () => {
        process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
        ctx2 = await createTestApp();
      });
      afterAll(async () => {
        process.env.MATCHING_ALLOWED_PAIRINGS = '';
        await ctx2.app.close();
      });

      it('requires the step, accepts allowed pairings only and stores them encrypted', async () => {
        const a = api(ctx2, await signInNamed(ctx2, B.phone, B.e164, B.name));
        const res = await a.post('/participants/me/start', START).expect(200);
        expect(res.body.missing).toContain('matchingDetails');
        await a.patch('/participants/me/basics', { gender: 'WOMAN' }).expect(422);
        await a
          .patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'WOMAN' })
          .expect(422);
        const ok = await a
          .patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' })
          .expect(200);
        expect(ok.body.gender).toBe('WOMAN');
        expect(ok.body.missing).not.toContain('matchingDetails');
        const row = await ctx2.prisma.participantProfile.findFirstOrThrow();
        expect(row.genderEncrypted).not.toMatch(/WOMAN|MAN/);
      });
    });
  });

  describe('intentions and preferences', () => {
    it('stores openness flags only where they apply (ADR 0003)', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      const res = await a
        .put('/participants/me/intention', {
          intention: 'MARRIAGE_ORIENTED',
          openToMarriage: true,
          openToSerious: true,
          availableToMeet: true,
        })
        .expect(200);
      expect(res.body.intention).toMatchObject({ openToMarriage: false, openToSerious: false });
      await a.put('/participants/me/intention', { intention: 'SERIOUS_RELATIONSHIP' }).expect(400);
    });

    it('validates preference ranges, lists and contradictions', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      await a.patch('/participants/me/preferences', { ageMin: 17 }).expect(400);
      await a.patch('/participants/me/preferences', { ageMin: 40, ageMax: 30 }).expect(422);
      await a
        .patch('/participants/me/preferences', { interests: ['READING', 'NOT_A_THING'] })
        .expect(400);
      await a
        .patch('/participants/me/preferences', {
          interests: [
            'READING',
            'TRAVEL',
            'COOKING',
            'FITNESS',
            'TECH',
            'GAMES',
            'DANCING',
            'FASHION',
            'FOOTBALL',
          ],
        })
        .expect(400);
      await a
        .patch('/participants/me/preferences', {
          dealBreakers: ['PARTNER_WANTS_CHILDREN', 'PARTNER_DOES_NOT_WANT_CHILDREN'],
        })
        .expect(422);
      await a.patch('/participants/me/preferences', { unknownField: 1 }).expect(400);
      // Partial updates merge.
      await a.patch('/participants/me/preferences', { ageMin: 25 }).expect(200);
      const res = await a.patch('/participants/me/preferences', { ageMax: 35 }).expect(200);
      expect(res.body.preferences).toMatchObject({ ageMin: 25, ageMax: 35 });
      // Required answers can be changed but not cleared.
      await a.patch('/participants/me/preferences', { ageMin: null }).expect(422);
    });
  });

  describe('faith (ADR 0004)', () => {
    it('needs its own consent; removing it deletes the answer and withdraws consent', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      await a
        .put('/participants/me/faith', { faith: 'MUSLIM', importance: 'PREFERRED' })
        .expect(400);
      await a
        .put('/participants/me/faith', {
          faith: 'PREFER_NOT_TO_SAY',
          importance: 'ESSENTIAL',
          consent: true,
        })
        .expect(422);
      const set = await a
        .put('/participants/me/faith', { faith: 'MUSLIM', importance: 'PREFERRED', consent: true })
        .expect(200);
      expect(set.body.faith).toEqual({ faith: 'MUSLIM', importance: 'PREFERRED' });
      const row = await ctx.prisma.participantPreferences.findFirstOrThrow();
      expect(row.faithEncrypted).not.toContain('MUSLIM');
      await a.patch('/privacy/disclosure-permissions', { FAITH: 'AFTER_MUTUAL' }).expect(200);

      const removed = await a.del('/participants/me/faith').expect(200);
      expect(removed.body.faith).toBeNull();
      expect(removed.body.disclosure.FAITH).toBe('HIDDEN');
      const after = await ctx.prisma.participantPreferences.findFirstOrThrow();
      expect(after.faithEncrypted).toBeNull();
      expect(after.faithImportanceEncrypted).toBeNull();
      const consent = await ctx.prisma.consentRecord.findFirstOrThrow({
        where: { type: 'SENSITIVE_DATA_FAITH' },
      });
      expect(consent.status).toBe('WITHDRAWN');
      expect(consent.withdrawnAt).not.toBeNull();
    });
  });

  describe('disclosure permissions and preview', () => {
    it('previews exactly what would be shared at each stage', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const a = api(ctx, cookie);
      await onboard(ctx, cookie);
      await a
        .put('/participants/me/faith', {
          faith: 'CHRISTIAN',
          importance: 'PREFERRED',
          consent: true,
        })
        .expect(200);

      const def = await a.get('/privacy/disclosure-preview').expect(200);
      const previewText = JSON.stringify(def.body.anonymousPreview);
      expect(previewText).not.toContain(B.name);
      expect(previewText).toContain('30–34');
      expect(previewText).not.toContain('Christian');
      expect(def.body.afterMutualApproval[0]).toEqual({ label: 'First name', value: B.name });

      await a
        .patch('/privacy/disclosure-permissions', { AREA: 'HIDDEN', FAITH: 'AFTER_MUTUAL' })
        .expect(200);
      const changed = await a.get('/privacy/disclosure-preview').expect(200);
      expect(JSON.stringify(changed.body)).not.toContain('Yaba');
      expect(changed.body.afterMutualApproval).toContainEqual({
        label: 'Faith',
        value: 'Christian',
      });
    });

    it('refuses levels a field does not allow', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.post('/participants/me/start', START).expect(200);
      await a.patch('/privacy/disclosure-permissions', { FAITH: 'PREVIEW' }).expect(422);
      await a.patch('/privacy/disclosure-permissions', { LIFESTYLE: 'PREVIEW' }).expect(422);
      await a.patch('/privacy/disclosure-permissions', { FIRST_NAME: 'HIDDEN' }).expect(400);
    });
  });

  describe('activation', () => {
    it('activates only when complete, then grants the participant role', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const a = api(ctx, cookie);
      await a.post('/participants/me/start', START).expect(200);
      const early = await a.post('/participants/me/activate').expect(422);
      expect(early.body.code).toBe('ONBOARDING_INCOMPLETE');
      expect(early.body.missing).toEqual(['basics', 'intention', 'partner', 'lifestyle']);

      await onboard(ctx, cookie);
      const res = await a.post('/participants/me/activate').expect(200);
      expect(res.body.status).toBe('ACTIVE');
      expect(res.body.missing).toEqual([]);
      const me = await a.get('/auth/me').expect(200);
      expect(me.body.roles).toContain('PARTICIPANT');
    });

    it('cannot activate after the participation consent is withdrawn', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      await onboard(ctx, cookie);
      await ctx.prisma.consentRecord.updateMany({
        where: { type: 'MATCHMAKING_PARTICIPATION' },
        data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
      });
      const res = await api(ctx, cookie).post('/participants/me/activate').expect(422);
      expect(res.body.code).toBe('CONSENT_REQUIRED');
    });
  });

  describe('platform-wide discovery opt-in', () => {
    it('is off by default and requires an active profile', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const a = api(ctx, cookie);
      await onboard(ctx, cookie);
      const def = await a.get('/matching/preferences').expect(200);
      expect(def.body).toMatchObject({ status: 'OPTED_OUT', considered: false });
      const early = await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(409);
      expect(early.body.code).toBe('PARTICIPATION_NOT_ACTIVE');
    });

    it('opts in with consent, pauses, auto-resumes, and opts out withdrawing consent', async () => {
      const cookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const a = api(ctx, cookie);
      await onboard(ctx, cookie);
      await a.post('/participants/me/activate').expect(200);

      const inn = await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
      expect(inn.body.status).toBe('OPTED_IN');
      // Opted in is not enough: identity verification (Phase 4) is still required (ADR 0007).
      expect(inn.body.considered).toBe(false);
      expect(inn.body.blockers.join(' ')).toMatch(/identity/i);
      expect(
        await ctx.prisma.consentRecord.count({
          where: { type: 'PLATFORM_DISCOVERY', status: 'GRANTED' },
        }),
      ).toBe(1);

      const paused = await a
        .post('/matching/preferences', { action: 'PAUSE', pauseDays: 7 })
        .expect(200);
      expect(paused.body.status).toBe('PAUSED');
      expect(paused.body.pausedUntil).not.toBeNull();

      await ctx.app.get(MaintenanceService).run(new Date(Date.now() + 8 * DAY));
      expect((await a.get('/matching/preferences').expect(200)).body.status).toBe('OPTED_IN');

      const out = await a.post('/matching/preferences', { action: 'OPT_OUT' }).expect(200);
      expect(out.body.status).toBe('OPTED_OUT');
      const c = await ctx.prisma.consentRecord.findFirstOrThrow({
        where: { type: 'PLATFORM_DISCOVERY' },
      });
      expect(c.status).toBe('WITHDRAWN');
    });
  });

  describe('withdrawal', () => {
    it('deletes matching answers, revokes trust grants and consents, and allows a fresh restart', async () => {
      const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const mCookie = await signInNamed(ctx, M.phone, M.e164, M.name);
      const b = api(ctx, bCookie);
      await onboard(ctx, bCookie);
      await b.put('/participants/me/faith', {
        faith: 'CHRISTIAN',
        importance: 'PREFERRED',
        consent: true,
      });
      await b.post('/participants/me/activate').expect(200);
      await b.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
      const invite = await b
        .post('/trusted-circle/invites', { permission: 'MATCHMAKER' })
        .expect(201);
      const token = (invite.body.link as string).split('/t/')[1]!;
      await api(ctx, mCookie).post('/trusted-by/invites/accept', { token }).expect(200);
      expect((await api(ctx, mCookie).get('/trusted-by').expect(200)).body).toHaveLength(1);

      const res = await b.post('/participants/me/withdraw').expect(200);
      expect(res.body.status).toBe('WITHDRAWN');
      expect(res.body.intention).toBeNull();
      expect(res.body.dateOfBirth).toBeNull();

      const userId = (await b.get('/auth/me')).body.id as string;
      expect(await ctx.prisma.participantPreferences.count({ where: { userId } })).toBe(0);
      expect(await ctx.prisma.relationshipIntention.count({ where: { userId } })).toBe(0);
      expect(await ctx.prisma.matchmakingPoolSetting.count({ where: { userId } })).toBe(0);
      expect((await b.get('/auth/me')).body.roles).toEqual(['MATCHMAKER']);
      expect((await api(ctx, mCookie).get('/trusted-by').expect(200)).body).toEqual([]);
      const active = await ctx.prisma.consentRecord.findMany({
        where: { userId, status: 'GRANTED', withdrawnAt: null },
      });
      // Their main photo stays where their name shows, so its sharing consent does too (ADR 0069).
      expect(active.map((c) => c.type).sort()).toEqual(['ACCOUNT_REGISTRATION', 'PROFILE_PHOTO_DISCLOSURE']);

      await b.patch('/participants/me/basics', { area: 'IKORODU' }).expect(409);
      const again = await b.post('/participants/me/start', START).expect(200);
      expect(again.body).toMatchObject({ status: 'ONBOARDING', dateOfBirth: null });
      expect(again.body.pool.status).toBe('OPTED_OUT');
    });
  });

  describe('Trusted Circle', () => {
    async function invite(cookie: string, permission = 'RECOMMENDER') {
      const res = await api(ctx, cookie)
        .post('/trusted-circle/invites', { permission })
        .expect(201);
      return {
        id: res.body.invite.id as string,
        token: (res.body.link as string).split('/t/')[1]!,
      };
    }

    it('adds a matchmaker through a single-use link; they see a name and permission only', async () => {
      const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const mCookie = await signInNamed(ctx, M.phone, M.e164, M.name);
      await onboard(ctx, bCookie);
      const { token } = await invite(bCookie, 'MATCHMAKER');
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(await ctx.prisma.trustInvite.count({ where: { tokenHash: token } })).toBe(0);

      const m = api(ctx, mCookie);
      const seen = await m.post('/trusted-by/invites/view', { token }).expect(200);
      expect(seen.body).toEqual({ participantName: B.name, permission: 'MATCHMAKER' });
      await m.post('/trusted-by/invites/accept', { token }).expect(200);
      await m.post('/trusted-by/invites/accept', { token }).expect(404);

      const list = await m.get('/trusted-by').expect(200);
      expect(list.body).toHaveLength(1);
      expect(Object.keys(list.body[0]).sort()).toEqual([
        'id',
        'name',
        'permission',
        'recommendation',
        'since',
      ]);
      expect(JSON.stringify(list.body)).not.toMatch(/YABA|SERIOUS|READING|ageMin/);

      const circle = await api(ctx, bCookie).get('/trusted-circle').expect(200);
      expect(circle.body.members).toEqual([
        expect.objectContaining({ name: M.name, permission: 'MATCHMAKER' }),
      ]);
      expect(circle.body.pendingInvites).toEqual([]);
    });

    it('rejects own, expired and revoked links', async () => {
      const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const mCookie = await signInNamed(ctx, M.phone, M.e164, M.name);
      await onboard(ctx, bCookie);
      const own = await invite(bCookie);
      const self = await api(ctx, bCookie)
        .post('/trusted-by/invites/accept', { token: own.token })
        .expect(409);
      expect(self.body.code).toBe('TRUST_SELF');

      await api(ctx, bCookie).del(`/trusted-circle/invites/${own.id}`).expect(204);
      await api(ctx, mCookie).post('/trusted-by/invites/view', { token: own.token }).expect(404);

      const old = await invite(bCookie);
      await ctx.prisma.trustInvite.update({
        where: { id: old.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const expired = await api(ctx, mCookie)
        .post('/trusted-by/invites/accept', { token: old.token })
        .expect(404);
      expect(expired.body.code).toBe('TRUST_INVITE_INVALID');
    });

    it('lets only the owner change or revoke a grant, and revocation is immediate', async () => {
      const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      const dCookie = await signInNamed(ctx, D.phone, D.e164, D.name);
      const mCookie = await signInNamed(ctx, M.phone, M.e164, M.name);
      await onboard(ctx, bCookie);
      await onboard(ctx, dCookie);
      const { token } = await invite(bCookie);
      const accepted = await api(ctx, mCookie)
        .post('/trusted-by/invites/accept', { token })
        .expect(200);
      const memberId = accepted.body.id as string;

      // Another participant (D) and the matchmaker themselves cannot touch B's grant.
      await api(ctx, dCookie)
        .patch(`/trusted-circle/${memberId}`, { permission: 'TRUSTED_MATCHMAKER' })
        .expect(404);
      await api(ctx, dCookie).del(`/trusted-circle/${memberId}`).expect(404);
      await api(ctx, mCookie).del(`/trusted-circle/${memberId}`).expect(404);

      const b = api(ctx, bCookie);
      const upd = await b
        .patch(`/trusted-circle/${memberId}`, { permission: 'TRUSTED_MATCHMAKER' })
        .expect(200);
      expect(upd.body.members[0].permission).toBe('TRUSTED_MATCHMAKER');
      await b.del(`/trusted-circle/${memberId}`).expect(204);
      expect((await api(ctx, mCookie).get('/trusted-by').expect(200)).body).toEqual([]);
    });

    it('requires the matchmaker to have a name before accepting', async () => {
      const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
      await onboard(ctx, bCookie);
      const { token } = await invite(bCookie);
      // N signs in but has not set a name.
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: N.phone }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({
          phone: N.phone,
          code: codeFrom(ctx, N.e164),
          acceptTerms: true,
          confirmAdult: true,
        })
        .expect(200);
      const nCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
      const refused = await api(ctx, nCookie)
        .post('/trusted-by/invites/accept', { token })
        .expect(422);
      expect(refused.body.code).toBe('NAME_REQUIRED');
    });

    it('suggests and adds the person whose invitation you accepted — and only that person', async () => {
      const mCookie = await signInNamed(ctx, M.phone, M.e164, M.name);
      const nominated = await api(ctx, mCookie)
        .post('/nominations', {
          nomineeName: B.name,
          phone: B.phone,
          relationship: 'FRIEND',
          channel: 'WHATSAPP_LINK',
        })
        .expect(201);
      const token = (nominated.body.share.link as string).split('/i/')[1]!;
      await ctx.http().post('/api/v1/invitations/accept/code').set(H).send({ token }).expect(202);
      const acc = await ctx
        .http()
        .post('/api/v1/invitations/accept')
        .set(H)
        .send({ token, code: codeFrom(ctx, B.e164), acceptTerms: true, confirmAdult: true })
        .expect(200);
      const bCookie = ([] as string[]).concat(acc.headers['set-cookie'] ?? [])[0]!.split(';')[0]!;
      const b = api(ctx, bCookie);
      await b.patch('/auth/me', { preferredName: B.name }).expect(200);
      await b.post('/participants/me/start', START).expect(200);

      const circle = await b.get('/trusted-circle').expect(200);
      expect(circle.body.suggestions).toEqual([{ invitationId: expect.any(String), name: M.name }]);
      const invitationId = circle.body.suggestions[0].invitationId as string;

      // Someone else cannot use B's accepted invitation to add themselves.
      const dCookie = await signInNamed(ctx, D.phone, D.e164, D.name);
      await api(ctx, dCookie).post('/participants/me/start', START).expect(200);
      await api(ctx, dCookie)
        .post('/trusted-circle/from-invitation', { invitationId, permission: 'MATCHMAKER' })
        .expect(404);

      const added = await b
        .post('/trusted-circle/from-invitation', { invitationId, permission: 'RECOMMENDER' })
        .expect(201);
      expect(added.body.members).toEqual([expect.objectContaining({ name: M.name })]);
      expect(added.body.suggestions).toEqual([]);
    });

    it('is unavailable to people who have not joined matchmaking', async () => {
      const a = api(ctx, await signInNamed(ctx, B.phone, B.e164, B.name));
      await a.get('/trusted-circle').expect(409);
      await a.post('/trusted-circle/invites', { permission: 'RECOMMENDER' }).expect(409);
    });
  });

  it('exposes no route that reads another person’s participation', async () => {
    const bCookie = await signInNamed(ctx, B.phone, B.e164, B.name);
    await onboard(ctx, bCookie);
    const bId = (await api(ctx, bCookie).get('/auth/me')).body.id as string;
    const m = api(ctx, await signInNamed(ctx, M.phone, M.e164, M.name));
    await m.get(`/participants/${bId}`).expect(404);
    const mine = await m.get('/participants/me').expect(200);
    expect(mine.body.status).toBe('NOT_STARTED');
    expect(JSON.stringify(mine.body)).not.toContain('YABA');
    await m.get('/privacy/disclosure-preview').expect(409);
  });
});
