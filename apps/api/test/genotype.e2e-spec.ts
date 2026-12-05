import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Bukola');
const M = p(2, 'Obinna');
const M2 = p(3, 'Kayode');

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Genotype (ADR 0038): asked, consented, never shown, and a two-way rule on who sees whom. */
describe('Genotype', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function single(who: Person, gender: 'WOMAN' | 'MAN', genotype: string): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    const a = api(ctx, cookie);
    await onboard(ctx, cookie);
    await a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await a.put('/participants/me/genotype', { genotype, consent: true }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await a.post('/participants/me/activate').expect(200);
    await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return { cookie, a, id };
  }

  const seen = async (who: Who) => ((await who.a.get('/discover').expect(200)).body.cards as { userId: string }[]).map((c) => c.userId);
  const photo = (viewer: Who, subject: Who) => ctx.http().get(`/api/v1/people/${subject.id}/photos/0`).set(H).set('Cookie', viewer.cookie);

  it('two possible carriers never see each other or each other’s photos; AA sees both', async () => {
    const w = await single(W, 'WOMAN', 'AS');
    const ss = await single(M, 'MAN', 'SS');
    const aa = await single(M2, 'MAN', 'AA');

    expect(await seen(w)).toEqual([aa.id]);
    expect(await seen(ss)).toEqual([]);
    expect(await seen(aa)).toEqual([w.id]);
    await photo(w, ss).expect(404);
    await photo(ss, w).expect(404);
    await photo(w, aa).expect(200);
    // Saying "Interested" to someone you can't see is a 404, like anyone else you can't see.
    await w.a.post(`/discover/${ss.id}`, { action: 'INTERESTED' }).expect(404);
  });

  it('is never part of what anyone else receives, and only the owner reads it back', async () => {
    const w = await single(W, 'WOMAN', 'AS');
    const aa = await single(M2, 'MAN', 'AA');
    const raw = JSON.stringify((await aa.a.get('/discover').expect(200)).body);
    expect(raw).not.toMatch(/genotype/i);
    expect(raw).not.toContain('"AS"');
    expect((await w.a.get('/participants/me').expect(200)).body.genotype).toBe('AS');
    // Stored encrypted; the audit log records that it changed, never the answer.
    const prefs = await ctx.prisma.participantPreferences.findUniqueOrThrow({ where: { userId: w.id } });
    expect(prefs.genotypeEncrypted).not.toContain('AS');
    const logs = await ctx.prisma.auditLog.findMany({ where: { action: 'participant.genotype_set', actorUserId: w.id } });
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain('"AS"');
  });

  it('needs its own consent; withdrawing deletes the answer and leaves you meeting AA only', async () => {
    const w = await single(W, 'WOMAN', 'AA');
    const as = await single(M, 'MAN', 'AS');
    expect(await seen(w)).toEqual([as.id]);

    await w.a.put('/participants/me/genotype', { genotype: 'AS', consent: false }).expect(400);
    await w.a.del('/participants/me/genotype').expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body.genotype).toBeNull();
    expect((await ctx.prisma.participantPreferences.findUniqueOrThrow({ where: { userId: w.id } })).genotypeEncrypted).toBeNull();
    expect(await seen(w)).toEqual([]);
    expect(await seen(as)).toEqual([]);
  });

  it('the companion (ADR 0039): opposite gender, a word cited like a verse, and nothing about anyone else', async () => {
    const w = await single(W, 'WOMAN', 'AA');
    const m = await single(M, 'MAN', 'AA');
    const tw = (await w.a.get('/companion').expect(200)).body;
    const tm = (await m.a.get('/companion').expect(200)).body;
    expect(tw.companion.name).toBe('Obi');
    expect(tm.companion.name).toBe('Phebe');
    expect(tw.word).toMatchObject({ chapter: expect.any(Number), verse: expect.any(Number), text: expect.any(String) });
    expect(['ALL', 'WOMEN']).toContain(tw.word.audience);
    expect(typeof tw.status).toBe('string');
    // The word stands alone: suggestions come as check-ins (ADR 0044).
    expect(tw.nudge).toBeUndefined();
    // Never another member's id, name or answers.
    expect(JSON.stringify(tw)).not.toContain(m.id);
    expect(JSON.stringify(tw)).not.toContain(M.name);
  });
});
