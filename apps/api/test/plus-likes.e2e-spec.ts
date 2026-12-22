import jpeg from 'jpeg-js';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// Several people are set up per test; slow on a busy machine.
jest.setTimeout(180_000);

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Bisola');
const M = p(2, 'Chidi');
const M2 = p(3, 'Dapo');

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}
interface Card {
  userId: string;
  circleId: string | null;
  secondLook?: boolean;
}

/** A set-up, open single with a photo. */
async function single(c: TestContext, who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
  const cookie = await signInNamed(c, who.phone, who.e164, who.name);
  const id = (await c.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
  const w = { cookie, a: api(c, cookie), id };
  await onboard(c, cookie);
  await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
  await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
  await c.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
  await w.a.post('/participants/me/activate').expect(200);
  await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
  return w;
}

/**
 * See who likes you, undo and second looks (ADR 0065 §1, §2.1, §2.6): free members get the count
 * and meet their likers first in Discover; the list, undo and second looks are Plus.
 */
describe('Plus: likes, undo and second looks', () => {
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

  const grantPlus = (who: Who) =>
    ctx.prisma.entitlement.create({
      data: { userId: who.id, source: 'STAFF', startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 30 * 86_400_000), externalRef: `test:${who.id}` },
    });
  const cards = async (who: Who) => ((await who.a.get('/discover').expect(200)).body as { cards: Card[] }).cards;
  const ids = async (who: Who) => (await cards(who)).map((c) => c.userId);
  const like = (from: Who, to: Who) => from.a.post(`/discover/${to.id}`, { action: 'INTERESTED' }).expect(200);

  it('free members see how many like them; the list is Plus, and an Entitlement row unlocks it', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    expect((await w.a.get('/interests/summary').expect(200)).body).toEqual({ count: 0, unlocked: false });
    await like(m, w);

    expect((await w.a.get('/interests/summary').expect(200)).body).toEqual({ count: 1, unlocked: false });
    const refused = (await w.a.get('/interests').expect(403)).body;
    expect(refused).toMatchObject({ code: 'PLUS_REQUIRED', feature: 'LIKES' });

    await grantPlus(w);
    expect((await w.a.get('/interests/summary').expect(200)).body).toEqual({ count: 1, unlocked: true });
    const list = (await w.a.get('/interests').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0].person.userId).toBe(m.id);
    // A Plus member has the list, so the liker isn't put in Discover as well.
    expect(await ids(w)).not.toContain(m.id);
    // Answering from the list stays free (it works for anyone; here with Plus).
    const yes = (await w.a.post(`/interests/${list[0].id}/respond`, { accept: true }).expect(200)).body;
    expect(yes.matched).toBe(true);
  });

  it('the widget teaser: a tiny blurred picture of the newest liker, for free and Plus alike; 404 with nobody waiting', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    const teaser = (who: Who) => ctx.http().get('/api/v1/interests/teaser').set(H).set('Cookie', who.cookie).buffer(true);
    await teaser(w).expect(404);
    expect((await ids(m)).includes(w.id)).toBe(true);
    await like(m, w);
    const res = await teaser(w).expect(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(res.headers['cache-control']).toContain('no-store');
    const img = jpeg.decode(res.body as Buffer);
    expect(img.width).toBeLessThanOrEqual(96);
    expect(img.height).toBeLessThanOrEqual(128);
    // Plus doesn't sharpen it: a home screen is seen by others.
    await grantPlus(w);
    expect(jpeg.decode((await teaser(w).expect(200)).body as Buffer).width).toBeLessThanOrEqual(96);
    // The liker has nobody waiting on them.
    await teaser(m).expect(404);
  });

  it('a liker comes first in a free member’s Discover, unmarked, and Interested makes the match', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    const m2 = await single(ctx, M2, 'MAN');
    const before = await ids(w);
    expect(before).toHaveLength(2);
    // Whoever comes second on their own merits likes her: they move to the front.
    const liker = before[1] === m.id ? m : m2;
    const likerId = liker.id;
    await like(liker, w);

    const after = await cards(w);
    expect(after.map((c) => c.userId)).toEqual([likerId, before[0]]);
    expect(after[0]!.secondLook).toBeUndefined();
    expect(new Set(after.map((c) => c.userId)).size).toBe(after.length);

    const res = (await w.a.post(`/discover/${likerId}`, { action: 'INTERESTED' }).expect(200)).body;
    expect(res.matched).toBe(true);
    expect(res.conversationId).toBeTruthy();
    expect(await ids(w)).toEqual([before[0]]);
    expect((await w.a.get('/interests/summary').expect(200)).body.count).toBe(0);
    // Answered like a like from the list: their row is accepted, nothing duplicated.
    expect(await ctx.prisma.interest.findMany({ where: { OR: [{ fromId: w.id, toId: likerId }, { fromId: likerId, toId: w.id }] }, select: { fromId: true, status: true } })).toEqual([
      { fromId: likerId, status: 'ACCEPTED' },
    ]);
  });

  it('"Not now" on a liker quietly declines it and is never visible to the sender', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    await like(m, w);
    expect((await ids(w))[0]).toBe(m.id);

    const res = (await w.a.post(`/discover/${m.id}`, { action: 'NOT_NOW' }).expect(200)).body;
    expect(res).toEqual({ matched: false, proposalId: null, conversationId: null });
    expect((await ctx.prisma.interest.findUniqueOrThrow({ where: { fromId_toId: { fromId: m.id, toId: w.id } } })).status).toBe('DECLINED');
    expect(await ids(w)).not.toContain(m.id);
    expect((await w.a.get('/interests/summary').expect(200)).body.count).toBe(0);

    // The sender sees exactly what they saw before: nothing about it, even with Plus.
    await grantPlus(m);
    expect((await m.a.get('/interests').expect(200)).body).toEqual([]);
    expect((await m.a.get('/interests/summary').expect(200)).body.count).toBe(0);
    expect(JSON.stringify((await m.a.get('/discover').expect(200)).body)).not.toMatch(/DECLINED|declin/i);
  });

  it('undoing a "Not now" needs Plus', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    await w.a.post(`/discover/${m.id}`, { action: 'NOT_NOW' }).expect(200);

    expect((await w.a.get('/discover/not-now').expect(403)).body).toMatchObject({ code: 'PLUS_REQUIRED', feature: 'UNDO' });
    expect((await w.a.post(`/discover/${m.id}/undo`).expect(403)).body).toMatchObject({ code: 'PLUS_REQUIRED', feature: 'UNDO' });
    expect(await ids(w)).not.toContain(m.id);

    await grantPlus(w);
    expect((await w.a.get('/discover/not-now').expect(200)).body.map((c: Card) => c.userId)).toEqual([m.id]);
    await w.a.post(`/discover/${m.id}/undo`).expect(204);
    expect(await ids(w)).toContain(m.id);
  });

  it('a second look comes back once, after 30 days, for Plus members only, and can still be answered', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    await w.a.post(`/discover/${m.id}`, { action: 'NOT_NOW' }).expect(200);
    const row = await ctx.prisma.interest.findUniqueOrThrow({ where: { fromId_toId: { fromId: w.id, toId: m.id } } });

    // Too soon, even with Plus.
    await grantPlus(w);
    expect(await ids(w)).not.toContain(m.id);
    await ctx.prisma.entitlement.deleteMany({ where: { userId: w.id } });

    await ctx.prisma.interest.update({ where: { id: row.id }, data: { createdAt: new Date(Date.now() - 31 * 86_400_000) } });
    // Free members never get second looks.
    expect(await ids(w)).not.toContain(m.id);
    expect((await ctx.prisma.interest.findUniqueOrThrow({ where: { id: row.id } })).secondLookAt).toBeNull();

    await grantPlus(w);
    const shown = await cards(w);
    expect(shown.map((c) => c.userId)).toEqual([m.id]);
    expect(shown[0]!.secondLook).toBe(true);
    expect((await ctx.prisma.interest.findUniqueOrThrow({ where: { id: row.id } })).secondLookAt).not.toBeNull();
    // Once only.
    expect(await ids(w)).not.toContain(m.id);

    // Answering it updates the same row (one row per pair).
    expect((await like(w, m)).body.matched).toBe(false);
    const again = await ctx.prisma.interest.findMany({ where: { fromId: w.id, toId: m.id } });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ id: row.id, status: 'PENDING' });
    expect((await m.a.get('/interests/summary').expect(200)).body.count).toBe(1);
  });
});

/** PLUS_FOR_EVERYONE (testing and the pilot): the Plus routes open for everyone. */
describe('Plus: PLUS_FOR_EVERYONE', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    process.env.PLUS_FOR_EVERYONE = 'true';
    ctx = await createTestApp();
    await resetDb(ctx);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    delete process.env.PLUS_FOR_EVERYONE;
    await ctx.app.close();
  });

  it('unlocks the list and undo without an entitlement', async () => {
    const w = await single(ctx, W, 'WOMAN');
    const m = await single(ctx, M, 'MAN');
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(200);
    expect((await w.a.get('/interests/summary').expect(200)).body).toEqual({ count: 1, unlocked: true });
    expect((await w.a.get('/interests').expect(200)).body).toHaveLength(1);
    await w.a.get('/discover/not-now').expect(200);
    expect(await ctx.prisma.entitlement.count()).toBe(0);
  });
});
