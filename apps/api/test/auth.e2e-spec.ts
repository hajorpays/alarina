import {
  codeFrom,
  createTestApp,
  emailCodeFrom,
  H,
  resetDb,
  signIn,
  signInByEmail,
  type TestContext,
} from './helpers';

// Fictional test numbers only.
const PHONE = '0803 000 0101';
const E164 = '+2348030000101';
const OTHER = '0905 000 0202';
const OTHER_E164 = '+2349050000202';

describe('Authentication (phone OTP + sessions)', () => {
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

  describe('POST /auth/otp/request', () => {
    it('returns an identical neutral response for new and existing numbers (no enumeration)', async () => {
      await signIn(ctx, PHONE, E164);
      const existing = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .send({ phone: PHONE });
      const fresh = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: OTHER });
      expect(existing.status).toBe(202);
      expect(fresh.status).toBe(202);
      expect(existing.body).toEqual(fresh.body);
    });

    it('rejects invalid phone numbers', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .send({ phone: '+44 7700 900123' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_PHONE');
    });

    it('rejects unexpected fields', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .send({ phone: PHONE, userId: 'x' });
      expect(res.status).toBe(400);
    });

    it('never stores the code in plaintext', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const code = codeFrom(ctx, E164);
      const rows = await ctx.prisma.otpChallenge.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]!.codeHash).not.toContain(code);
      expect(rows[0]!.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(rows)).not.toContain('2348030000101');
    });

    it('uses discreet SMS wording', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const body = ctx.sms.latestFor(E164)!.body.toLowerCase();
      for (const word of ['date', 'dating', 'match', 'love', 'relationship', 'introduc']) {
        expect(body).not.toContain(word);
      }
    });

    it('enforces the per-phone hourly limit', async () => {
      for (let i = 0; i < 5; i++) {
        await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      }
      const res = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE });
      expect(res.status).toBe(429);
      expect(res.body.code).toBe('OTP_RATE_LIMITED');
    });

    it('caps codes to one address per day, even once each hour is clear', async () => {
      const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < 5; i++) {
          await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
        }
        // Move this hour's codes back out of the hourly window (still within the day).
        await ctx.prisma.otpChallenge.updateMany({
          where: { createdAt: { gt: hoursAgo(1) } },
          data: { createdAt: hoursAgo(2 + round) },
        });
      }
      const res = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE });
      expect(res.status).toBe(429);
      expect(res.body.code).toBe('OTP_RATE_LIMITED');
      // A day later the address can be sent codes again.
      await ctx.prisma.otpChallenge.updateMany({ data: { createdAt: hoursAgo(25) } });
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
    });

    it('reports delivery failure honestly and does not leave a usable challenge', async () => {
      ctx.sms.simulateFailureOnce();
      const res = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('OTP_DELIVERY_FAILED');
      expect(await ctx.prisma.otpChallenge.count()).toBe(0);
    });
  });

  describe('POST /auth/otp/verify', () => {
    it('registers a new account only with explicit consent, granting MATCHMAKER but never PARTICIPANT', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const code = codeFrom(ctx, E164);

      const noConsent = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code });
      expect(noConsent.status).toBe(422);
      expect(noConsent.body.code).toBe('CONSENT_REQUIRED');
      expect(await ctx.prisma.user.count()).toBe(0);

      // Same correct code still works once consent is given.
      const ok = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code, acceptTerms: true, confirmAdult: true });
      expect(ok.status).toBe(200);
      expect(ok.body.isNewAccount).toBe(true);
      expect(ok.body.user.roles).toEqual(['MATCHMAKER']);
      expect(ok.body.user.phoneMasked).toBe('+234803•••0101');

      const consents = await ctx.prisma.consentRecord.findMany();
      expect(consents).toHaveLength(1);
      expect(consents[0]).toMatchObject({
        type: 'ACCOUNT_REGISTRATION',
        status: 'GRANTED',
        policyVersion: 'terms=terms-ver-2026-11-01;privacy=privacy-v-2026-11-01',
        source: 'WEB_SIGN_IN',
      });

      const user = await ctx.prisma.user.findFirstOrThrow();
      expect(user.phoneEncrypted).not.toContain('2348030000101');
      expect(user.phoneHash).not.toContain('2348030000101');
    });

    it('requires both consent flags, not just one', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: codeFrom(ctx, E164), acceptTerms: true });
      expect(res.status).toBe(422);
    });

    it('does not ask returning users for consent again when the policy is unchanged', async () => {
      await signIn(ctx, PHONE, E164, { face: false });
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: codeFrom(ctx, E164) });
      expect(res.status).toBe(200);
      expect(res.body.isNewAccount).toBe(false);
      expect(await ctx.prisma.consentRecord.count()).toBe(1);
    });

    it('rejects a wrong code without revealing account existence, and the code is single-use', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const code = codeFrom(ctx, E164);
      const wrong = code === '000000' ? '111111' : '000000';

      const bad = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: wrong });
      expect(bad.status).toBe(401);
      expect(bad.body.code).toBe('OTP_INVALID');

      const payload = { phone: PHONE, code, acceptTerms: true, confirmAdult: true };
      await ctx.http().post('/api/v1/auth/otp/verify').set(H).send(payload).expect(200);
      const reuse = await ctx.http().post('/api/v1/auth/otp/verify').set(H).send(payload);
      expect(reuse.status).toBe(401);
    });

    it('locks the challenge after too many wrong attempts, even if the right code follows', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const code = codeFrom(ctx, E164);
      const wrong = code === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) {
        await ctx
          .http()
          .post('/api/v1/auth/otp/verify')
          .set(H)
          .send({ phone: PHONE, code: wrong })
          .expect(401);
      }
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code, acceptTerms: true, confirmAdult: true });
      expect(res.status).toBe(401);
    });

    it("cannot use one number's code to sign in as another number", async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: OTHER }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: OTHER, code: codeFrom(ctx, E164), acceptTerms: true, confirmAdult: true });
      // Codes are random, so in the 1-in-a-million case they coincide this is not a cross-use.
      if (codeFrom(ctx, E164) !== codeFrom(ctx, OTHER_E164)) expect(res.status).toBe(401);
    });

    it('invalidates older codes when a new one is requested', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const first = codeFrom(ctx, E164);
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const second = codeFrom(ctx, E164);
      if (first === second) return;
      await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: first, acceptTerms: true, confirmAdult: true })
        .expect(401);
    });

    it('blocks suspended accounts', async () => {
      await signIn(ctx, PHONE, E164);
      await ctx.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: codeFrom(ctx, E164) });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('ACCOUNT_UNAVAILABLE');
    });

    it('sets a hardened session cookie and stores only its hash', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ phone: PHONE }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ phone: PHONE, code: codeFrom(ctx, E164), acceptTerms: true, confirmAdult: true })
        .expect(200);
      const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? [])[0]!;
      expect(cookie).toMatch(/^alarina_session=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      const token = cookie.split(';')[0]!.split('=')[1]!;
      const session = await ctx.prisma.session.findFirstOrThrow();
      expect(session.tokenHash).not.toBe(token);
      expect(session.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('email sign-in (ADR 0023)', () => {
    const EMAIL = 'ada.test@example.com';

    it('emails a discreet code, with the same neutral response for new and existing addresses', async () => {
      await signInByEmail(ctx, EMAIL);
      const existing = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .send({ email: EMAIL });
      const fresh = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .send({ email: 'someone.new@example.com' });
      expect(existing.status).toBe(202);
      expect(existing.body).toEqual(fresh.body);
      expect(existing.body.message).toMatch(/email/);
      const mail = ctx.email.latestFor(EMAIL)!;
      expect(mail.tag).toBe('sign-in-code');
      expect(`${mail.subject} ${mail.text}`.toLowerCase()).not.toMatch(/dating|match|love/);
      // No SMS is sent for an email sign-in.
      expect(ctx.sms.list()).toHaveLength(0);
    });

    it('creates an email-only account: no phone, MATCHMAKER only, address stored encrypted', async () => {
      const cookie = await signInByEmail(ctx, '  Ada.Test@Example.COM ');
      const me = (await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200)).body;
      expect(me).toMatchObject({
        phoneMasked: null,
        emailMasked: 'ad•••@example.com',
        roles: ['MATCHMAKER'],
      });
      const u = await ctx.prisma.user.findFirstOrThrow();
      expect(u.phoneHash).toBeNull();
      expect(u.emailVerifiedAt).not.toBeNull();
      expect(JSON.stringify(u)).not.toContain('example.com');
    });

    it('signs the same person back in, whatever the case of the address', async () => {
      await signInByEmail(ctx, EMAIL);
      await signInByEmail(ctx, 'ADA.TEST@example.com');
      expect(await ctx.prisma.user.count()).toBe(1);
    });

    it("rejects invalid addresses and one address's code for another", async () => {
      const bad = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: 'ada@' });
      expect(bad.body.code).toBe('INVALID_EMAIL');
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({
          email: 'other@example.com',
          code: emailCodeFrom(ctx, EMAIL),
          acceptTerms: true,
          confirmAdult: true,
        });
      expect(res.status).toBe(401);
    });

    it('enforces the hourly limit per address', async () => {
      for (let i = 0; i < 5; i++) {
        await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      }
      const res = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL });
      expect(res.status).toBe(429);
    });

    it('reports email delivery failure honestly', async () => {
      ctx.email.simulateFailureOnce();
      const res = await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL });
      expect(res.status).toBe(503);
      expect(await ctx.prisma.otpChallenge.count()).toBe(0);
    });

    it('a phone account and an email account are separate', async () => {
      await signIn(ctx, PHONE, E164);
      await signInByEmail(ctx, EMAIL);
      expect(await ctx.prisma.user.count()).toBe(2);
    });
  });

  describe('sessions', () => {
    it('requires authentication for /auth/me', async () => {
      const res = await ctx.http().get('/api/v1/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    });

    it('rejects forged session tokens', async () => {
      await ctx
        .http()
        .get('/api/v1/auth/me')
        .set('Cookie', 'alarina_session=forged-token')
        .expect(401);
    });

    it('returns only a minimal profile from /auth/me', async () => {
      const cookie = await signIn(ctx, PHONE, E164);
      const res = await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(Object.keys(res.body).sort()).toEqual([
        'createdAt',
        'emailMasked',
        'hasPhoto',
        'id',
        'phoneMasked',
        'preferredName',
        'roles',
        'signInMethods',
      ]);
      expect(JSON.stringify(res.body)).not.toContain('phoneHash');
    });

    it('logout revokes the session server-side', async () => {
      const cookie = await signIn(ctx, PHONE, E164);
      await ctx.http().post('/api/v1/auth/logout').set(H).set('Cookie', cookie).expect(204);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it('logout-all revokes every device', async () => {
      const a = await signIn(ctx, PHONE, E164);
      const b = await signIn(ctx, PHONE, E164);
      await ctx.http().post('/api/v1/auth/logout-all').set(H).set('Cookie', a).expect(204);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', b).expect(401);
    });

    it('expires idle sessions', async () => {
      const cookie = await signIn(ctx, PHONE, E164);
      await ctx.prisma.session.updateMany({
        data: { lastSeenAt: new Date(Date.now() - 8 * 86_400_000) },
      });
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it('suspension takes effect immediately on existing sessions', async () => {
      const cookie = await signIn(ctx, PHONE, E164);
      await ctx.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it("lists own sessions and cannot revoke another user's session (IDOR)", async () => {
      const mine = await signIn(ctx, PHONE, E164);
      const theirs = await signIn(ctx, OTHER, OTHER_E164);
      const theirList = await ctx
        .http()
        .get('/api/v1/auth/sessions')
        .set('Cookie', theirs)
        .expect(200);
      const theirId = theirList.body[0].id as string;

      const myList = await ctx.http().get('/api/v1/auth/sessions').set('Cookie', mine).expect(200);
      expect(myList.body).toHaveLength(1);
      expect(myList.body[0].current).toBe(true);
      expect(myList.body.map((s: { id: string }) => s.id)).not.toContain(theirId);

      await ctx
        .http()
        .delete(`/api/v1/auth/sessions/${theirId}`)
        .set(H)
        .set('Cookie', mine)
        .expect(404);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', theirs).expect(200);
    });
  });

  describe('native app session transport (ADR 0025)', () => {
    const EMAIL = 'native.tester@example.com';
    const NATIVE = { 'x-alarina-client': 'native' };

    async function nativeSignIn(): Promise<string> {
      await ctx.http().post('/api/v1/auth/otp/request').set(NATIVE).send({ email: EMAIL }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(NATIVE)
        .send({ email: EMAIL, code: emailCodeFrom(ctx, EMAIL), acceptTerms: true, confirmAdult: true })
        .expect(200);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(typeof res.body.sessionToken).toBe('string');
      return res.body.sessionToken as string;
    }

    it('returns the token in the body (no cookie) and accepts it as a Bearer token', async () => {
      const token = await nativeSignIn();
      const me = await ctx.http().get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
      expect(me.body.emailMasked).toBeTruthy();
      const stored = await ctx.prisma.session.findMany({ select: { tokenHash: true } });
      expect(JSON.stringify(stored)).not.toContain(token);
    });

    it('refuses a staff account in the app and ends that session; the web still works (ADR 0054)', async () => {
      const token = await nativeSignIn();
      const user = await ctx.prisma.user.findFirstOrThrow({ where: { sessions: { some: {} } }, orderBy: { createdAt: 'desc' }, select: { id: true } });
      await ctx.prisma.userRole.create({ data: { userId: user.id, role: 'SUPPORT_AGENT' } });
      const bearer = { ...NATIVE, Authorization: `Bearer ${token}` };
      const refused = await ctx.http().get('/api/v1/auth/me').set(bearer).expect(403);
      expect(refused.body.code).toBe('STAFF_NOT_IN_APP');
      // The session is over: even a member route now answers 401, not 403.
      await ctx.http().get('/api/v1/auth/me').set(bearer).expect(401);
      const cookie = await signInByEmail(ctx, EMAIL);
      await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      await ctx.prisma.userRole.deleteMany({ where: { userId: user.id, role: 'SUPPORT_AGENT' } });
    });

    it('never returns the token to web clients', async () => {
      await ctx.http().post('/api/v1/auth/otp/request').set(H).send({ email: EMAIL }).expect(202);
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/verify')
        .set(H)
        .send({ email: EMAIL, code: emailCodeFrom(ctx, EMAIL), acceptTerms: true, confirmAdult: true })
        .expect(200);
      expect(res.body.sessionToken).toBeUndefined();
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('rejects malformed or forged Bearer tokens, and does not fall back to the cookie', async () => {
      const cookie = await signInByEmail(ctx, 'web.tester@example.com');
      await ctx.http().get('/api/v1/auth/me').set('Authorization', 'Bearer forged-token-forged-token').expect(401);
      await ctx.http().get('/api/v1/auth/me').set('Authorization', 'Basic abc').expect(401);
      await ctx
        .http()
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer not-a-real-session-token-xyz')
        .set('Cookie', cookie)
        .expect(401);
    });

    it('still requires the client header on state-changing requests', async () => {
      const token = await nativeSignIn();
      const res = await ctx.http().post('/api/v1/auth/logout').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CSRF_HEADER_MISSING');
    });

    it('logout revokes a Bearer session server-side', async () => {
      const token = await nativeSignIn();
      const auth = { Authorization: `Bearer ${token}` };
      await ctx.http().post('/api/v1/auth/logout').set(NATIVE).set(auth).expect(204);
      await ctx.http().get('/api/v1/auth/me').set(auth).expect(401);
    });
  });
});
