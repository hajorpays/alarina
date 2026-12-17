import jpeg from 'jpeg-js';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { lagosDay } from '../src/plus/plus.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Adaeze');
const M = p(2, 'Chinedu');
const M2 = p(3, 'Babatunde');
const M3 = p(4, 'Ifeanyi');
const W2 = p(5, 'Kemi');

const DAY = 86_400_000;

// Several people each set up through the real API: slow on a busy machine.
jest.setTimeout(240_000);

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** A real (decodable) fictional JPEG: a plain gradient, no face or content. */
function realJpeg(width = 640, height = 800): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 255) / width;
      data[i + 1] = (y * 255) / height;
      data[i + 2] = 120;
      data[i + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 80).data);
}

/** Today's Best Fit and Your week in numbers (ADR 0065 §2.2, §2.8), with the paywall on. */
describe('Plus: Today’s Best Fit and Your week', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    process.env.PAYWALL_ENABLED = 'true';
    process.env.PLUS_TRIAL_DAYS = '0'; // free members stay free in these tests
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    delete process.env.PAYWALL_ENABLED;
    delete process.env.PLUS_TRIAL_DAYS;
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function single(who: Person, gender: 'WOMAN' | 'MAN', photo: Buffer = fakeJpeg(1080, 1350)): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    const w = { cookie, a: api(ctx, cookie), id };
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(photo).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }
  async function givePlus(who: Who) {
    await ctx.prisma.entitlement.create({
      data: { userId: who.id, source: 'MOCK', plan: 'monthly', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 30 * DAY), externalRef: `test:${who.id}` },
    });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bestFit = async (who: Who): Promise<any> => (await who.a.get('/plus/best-fit').expect(200)).body;

  it('Plus: one pick for the day, with plain reasons, that stays put', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const m2 = await single(M2, 'MAN');
    await givePlus(w);

    const first = await bestFit(w);
    expect(first).toMatchObject({ available: true, unlocked: true, day: lagosDay().toISOString().slice(0, 10) });
    expect([m.id, m2.id]).toContain(first.card.userId);
    expect(Array.isArray(first.reasons)).toBe(true);
    expect(first.reasons.length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(first)).not.toMatch(/score/i);

    // Someone new turning up doesn't change today's pick.
    await single(M3, 'MAN');
    for (let i = 0; i < 2; i++) expect((await bestFit(w)).card.userId).toBe(first.card.userId);
    expect(await ctx.prisma.dailyBestFit.count({ where: { userId: w.id } })).toBe(1);

    // Plus members see the photo through the normal route.
    await ctx.http().get(`/api/v1/people/${first.card.userId}/photos/0`).set(H).set('Cookie', w.cookie).expect(200);
  });

  it('is gone for the day once answered, never replaced by someone else', async () => {
    const w = await single(W, 'WOMAN');
    await single(M, 'MAN');
    await single(M2, 'MAN');
    await givePlus(w);

    const { card } = await bestFit(w);
    await w.a.post(`/discover/${card.userId}`, { action: 'NOT_NOW' }).expect(200);
    expect(await bestFit(w)).toMatchObject({ card: null, available: false, reasons: [] });
    // The other man is still in Discover, but today's Best Fit isn't picked again.
    expect((await w.a.get('/discover').expect(200)).body.cards).toHaveLength(1);
    expect((await bestFit(w)).available).toBe(false);
  });

  it('respects every hard rule and blocks', async () => {
    const w = await single(W, 'WOMAN');
    await single(W2, 'WOMAN'); // not who she looks for
    await givePlus(w);
    expect(await bestFit(w)).toMatchObject({ card: null, available: false });
    // Nothing kept while nobody fits, so someone who fits later today can still be picked.
    expect(await ctx.prisma.dailyBestFit.count()).toBe(0);

    const m = await single(M, 'MAN');
    expect((await bestFit(w)).card.userId).toBe(m.id);
    await ctx.prisma.block.create({ data: { blockerId: m.id, blockedId: w.id } });
    expect(await bestFit(w)).toMatchObject({ card: null, available: false });
    await ctx.http().get('/api/v1/plus/best-fit/teaser').set(H).set('Cookie', w.cookie).expect(404);
  });

  it('free: the reasons and a blurred teaser, never a name or id', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN', realJpeg());

    const res = await w.a.get('/plus/best-fit').expect(200);
    expect(res.body).toMatchObject({ card: null, available: true, unlocked: false });
    expect(Array.isArray(res.body.reasons)).toBe(true);
    expect(res.text).not.toContain(m.id);
    expect(res.text).not.toContain(M.name);

    const teaser = await ctx.http().get('/api/v1/plus/best-fit/teaser').set(H).set('Cookie', w.cookie).buffer(true).expect(200);
    expect(teaser.headers['content-type']).toContain('image/jpeg');
    const img = jpeg.decode(teaser.body as Buffer);
    expect(img.width).toBeLessThanOrEqual(60);
    expect(img.height).toBeLessThanOrEqual(80);

    // Upgrading the same day reveals the same person.
    await givePlus(w);
    expect((await bestFit(w)).card.userId).toBe(m.id);

    // Someone without a pick today gets nothing from the teaser.
    const m2 = await single(M2, 'MAN');
    await ctx.http().get('/api/v1/plus/best-fit/teaser').set(H).set('Cookie', m2.cookie).expect(404);
  });

  it('week in numbers: views from Discover, Interested and likes, small numbers as "a few", Plus only', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');

    // Free: the week needs Plus.
    const locked = await m.a.get('/plus/week').expect(403);
    expect(locked.body).toMatchObject({ code: 'PLUS_REQUIRED', feature: 'WEEK_NUMBERS' });

    for (let i = 0; i < 3; i++) await w.a.get('/discover').expect(200);
    await new Promise((r) => setTimeout(r, 200)); // views are recorded without holding up Discover
    const today = lagosDay();
    expect((await ctx.prisma.cardViewDay.findUniqueOrThrow({ where: { userId_day: { userId: m.id, day: today } } })).views).toBe(3);

    await givePlus(m);
    let week = (await m.a.get('/plus/week').expect(200)).body;
    expect(week).toMatchObject({ views: null, interested: null, topLiked: null, to: today.toISOString().slice(0, 10) });

    // Earlier this week, and one Interested with a like on the main photo.
    await ctx.prisma.cardViewDay.create({ data: { userId: m.id, day: new Date(today.getTime() - 3 * DAY), views: 4 } });
    await ctx.prisma.cardViewDay.create({ data: { userId: m.id, day: new Date(today.getTime() - 9 * DAY), views: 50 } }); // outside the week
    await w.a.post(`/discover/${m.id}`, { action: 'INTERESTED', liked: 'photo:0' }).expect(200);
    week = (await m.a.get('/plus/week').expect(200)).body;
    expect(week.views).toBe(7);
    expect(week.interested).toBeNull(); // one is "a few"
    expect(week.topLiked).toBe('photo:0');

    // Retention: old daily counts go.
    await ctx.prisma.cardViewDay.create({ data: { userId: m.id, day: new Date(today.getTime() - 40 * DAY), views: 2 } });
    const run = await ctx.app.get(MaintenanceService).run();
    expect(run.plusStatsPurged).toBeGreaterThanOrEqual(1);
    expect(await ctx.prisma.cardViewDay.count({ where: { userId: m.id } })).toBe(3);
  });

  it('a "Not now" is never counted as Interested', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    await givePlus(m);
    await w.a.post(`/discover/${m.id}`, { action: 'NOT_NOW' }).expect(200);
    // Pretend four more Interested arrived: with the Not now, it would reach 5.
    const others = await Promise.all(
      [11, 12, 13, 14].map((n) => ctx.prisma.user.create({ data: { preferredName: `Fictional ${n}`, emailHash: `fictional-${n}-hash` } })),
    );
    for (const o of others) {
      await ctx.prisma.interest.create({ data: { fromId: o.id, toId: m.id, source: 'OPEN', status: 'PENDING', expiresAt: new Date(Date.now() + 7 * DAY) } });
    }
    expect((await m.a.get('/plus/week').expect(200)).body.interested).toBeNull();
    const fifth = await ctx.prisma.user.create({ data: { preferredName: 'Fictional 15', emailHash: 'fictional-15-hash' } });
    await ctx.prisma.interest.create({ data: { fromId: fifth.id, toId: m.id, source: 'OPEN', status: 'DECLINED', expiresAt: new Date() } });
    expect((await m.a.get('/plus/week').expect(200)).body.interested).toBe(5);
  });
});
