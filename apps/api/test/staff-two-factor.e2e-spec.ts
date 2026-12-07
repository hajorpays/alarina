import { totpCode, totpStep } from '../src/auth/totp';
import { api, createTestApp, resetDb, signIn, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 943 00${String(n).padStart(2, '0')}`,
  e164: `+23480394300${String(n).padStart(2, '0')}`,
  name,
});
const ANALYST = p(1, 'Ayodeji Analyst');
const BOSS = p(2, 'Ayodeji Admin');
const MEMBER = p(3, 'Kemi');

/** Staff need a code from an authenticator app before any staff tool (security-controls gap). */
describe('Staff second factor', () => {
  let ctx: TestContext;
  jest.setTimeout(120_000);

  beforeAll(async () => {
    process.env.STAFF_2FA_REQUIRED = 'true';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    delete process.env.STAFF_2FA_REQUIRED;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function staff(who: Person, role: string) {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    await ctx.prisma.userRole.create({ data: { userId: id, role: role as never } });
    return { a: api(ctx, cookie), id };
  }
  /** Sets up the authenticator app on this session and returns its secret. */
  async function enrol(a: ReturnType<typeof api>): Promise<string> {
    const { secret } = (await a.post('/auth/staff-2fa/setup').expect(200)).body as { secret: string };
    await a.post('/auth/staff-2fa/verify', { code: totpCode(secret, totpStep()) }).expect(200);
    return secret;
  }

  it('staff tools stay closed until a code from the app is entered, then open for that session', async () => {
    const s = await staff(ANALYST, 'ANALYST');
    const blocked = await s.a.get('/admin/analytics').expect(403);
    expect(blocked.body.code).toBe('STAFF_2FA_REQUIRED');
    expect((await s.a.get('/auth/staff-2fa').expect(200)).body).toEqual({ required: true, enrolled: false, verified: false });

    const setup = (await s.a.post('/auth/staff-2fa/setup').expect(200)).body as { secret: string; uri: string };
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(setup.uri).not.toMatch(/@/); // no email in the label
    // Stored encrypted, never as the plain secret.
    const row = await ctx.prisma.staffTotp.findUniqueOrThrow({ where: { userId: s.id } });
    expect(row.secretEncrypted).not.toContain(setup.secret);

    const wrong = await s.a.post('/auth/staff-2fa/verify', { code: '000000' }).expect(403);
    expect(wrong.body.code).toBe('WRONG_CODE');
    await s.a.get('/admin/analytics').expect(403);

    await s.a.post('/auth/staff-2fa/verify', { code: totpCode(setup.secret, totpStep()) }).expect(200);
    await s.a.get('/admin/analytics').expect(200);
    expect((await s.a.get('/auth/staff-2fa').expect(200)).body).toEqual({ required: true, enrolled: true, verified: true });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'staff_2fa.failed', actorUserId: s.id } })).toBe(1);
  });

  it('a new sign-in asks again, a used code never works twice, and a stolen inbox alone cannot replace the app', async () => {
    const s = await staff(ANALYST, 'ANALYST');
    const secret = await enrol(s.a);
    const usedCode = totpCode(secret, totpStep());

    // Same person, another device (or someone who only has the email inbox).
    const other = api(ctx, await signIn(ctx, ANALYST.phone, ANALYST.e164));
    await other.get('/admin/analytics').expect(403);
    expect((await other.get('/auth/staff-2fa').expect(200)).body).toEqual({ required: true, enrolled: true, verified: false });
    expect((await other.post('/auth/staff-2fa/verify', { code: usedCode }).expect(403)).body.code).toBe('WRONG_CODE');
    expect((await other.post('/auth/staff-2fa/setup').expect(403)).body.code).toBe('STAFF_2FA_REQUIRED');

    // The next code (one step ahead is allowed for clock drift) works.
    await other.post('/auth/staff-2fa/verify', { code: totpCode(secret, totpStep() + 1) }).expect(200);
    await other.get('/admin/analytics').expect(200);
  });

  it('is only for staff, and members are not affected', async () => {
    const cookie = await signInNamed(ctx, MEMBER.phone, MEMBER.e164, MEMBER.name);
    const m = api(ctx, cookie);
    await m.get('/auth/staff-2fa').expect(403);
    await m.post('/auth/staff-2fa/setup').expect(403);
    await m.get('/auth/me').expect(200);
  });

  it('a super admin resets a colleague (signing them out), but never themselves', async () => {
    const analyst = await staff(ANALYST, 'ANALYST');
    await enrol(analyst.a);
    const boss = await staff(BOSS, 'SUPER_ADMIN');

    // The reset is a staff route: the super admin needs their own second factor first.
    expect((await boss.a.post(`/admin/staff/${analyst.id}/reset-2fa`).expect(403)).body.code).toBe('STAFF_2FA_REQUIRED');
    await enrol(boss.a);
    await boss.a.post(`/admin/staff/${boss.id}/reset-2fa`).expect(403);
    await boss.a.post(`/admin/staff/${analyst.id}/reset-2fa`).expect(204);

    await analyst.a.get('/auth/me').expect(401);
    const again = api(ctx, await signIn(ctx, ANALYST.phone, ANALYST.e164));
    expect((await again.get('/auth/staff-2fa').expect(200)).body.enrolled).toBe(false);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'staff_2fa.reset', targetId: analyst.id } })).toBe(1);

    // Not a staff account (or no account): the same answer.
    const member = await signInNamed(ctx, MEMBER.phone, MEMBER.e164, MEMBER.name);
    const memberId = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: MEMBER.name } })).id;
    await boss.a.post(`/admin/staff/${memberId}/reset-2fa`).expect(404);
    await boss.a.post('/admin/staff/00000000-0000-4000-8000-000000000000/reset-2fa').expect(404);
    await api(ctx, member).get('/auth/me').expect(200);
  });
});
