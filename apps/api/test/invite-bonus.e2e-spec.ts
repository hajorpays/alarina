import { APP_CONFIG, type AppConfig } from '../src/config/env';
import { pair } from '../src/friends/friends.service';
import { InviteBonusService } from '../src/plus/invite-bonus.service';
import { CompanionService } from '../src/circles/companion.service';
import { api, createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

// Fictional people only.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface Who {
  id: string;
  a: ReturnType<typeof api>;
}

/** Bring a friend, both get extra Interested (ADR 0071). */
describe('Invite bonus', () => {
  let ctx: TestContext;
  let bonus: InviteBonusService;
  jest.setTimeout(180_000);

  const ENV = { INVITE_BONUS_INTERESTS: '5', INVITE_BONUS_FRIENDS_PER_WEEK: '2' };
  beforeAll(async () => {
    Object.assign(process.env, ENV);
    ctx = await createTestApp();
    bonus = ctx.app.get(InviteBonusService);
  });
  afterAll(async () => {
    for (const k of Object.keys(ENV)) delete process.env[k];
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  /** A member who joined `joinedDaysAgo` days ago (with a face photo unless `face: false`). */
  async function member(email: string, name: string, joinedDaysAgo: number, face = true): Promise<Who> {
    const a = api(ctx, await signInByEmail(ctx, email, { face }));
    const id = (await a.get('/auth/me').expect(200)).body.id as string;
    await ctx.prisma.user.update({ where: { id }, data: { preferredName: name, createdAt: new Date(Date.now() - joinedDaysAgo * DAY) } });
    return { id, a };
  }
  async function friends(a: Who, b: Who, at = new Date()): Promise<void> {
    await ctx.prisma.friendship.create({ data: { ...pair(a.id, b.id), askedById: a.id, source: 'INVITE', status: 'ACCEPTED', acceptedAt: at } });
  }
  const banked = async (who: Who) => (await ctx.prisma.user.findUniqueOrThrow({ where: { id: who.id } })).bonusInterests;

  it('a friend who joins through you and adds a photo: both get 5 extra Interested, once', async () => {
    const ada = await member('ada.inv@example.com', 'Ada', 60);
    const bayo = await member('bayo.inv@example.com', 'Bayo', 0);
    await friends(ada, bayo);

    expect(await bonus.sweep()).toBe(2);
    expect(await bonus.sweep()).toBe(0); // each reward once
    expect(await banked(ada)).toBe(5);
    expect(await banked(bayo)).toBe(5);

    const view = (await ada.a.get('/invite').expect(200)).body;
    expect(view).toEqual({ bonus: 5, bonusLeft: 5, friendsThisWeek: 1, friendsPerWeek: 2 });
  });

  it('nothing without a photo yet, for friends made long after joining, or for the review world', async () => {
    const ada = await member('ada.none@example.com', 'Ada', 60);
    const noFace = await member('chidi.none@example.com', 'Chidi', 0, false);
    await friends(ada, noFace);
    const late = await member('dupe.none@example.com', 'Dupe', 10); // friends 10 days after joining
    await friends(ada, late);
    const demo = await member('demo.none@example.com', 'Demo', 0);
    await ctx.prisma.user.update({ where: { id: demo.id }, data: { reviewDemo: true } });
    await friends(ada, demo);

    expect(await bonus.sweep()).toBe(0);
    expect(await banked(ada)).toBe(0);
  });

  it('whoever brought them gets at most INVITE_BONUS_FRIENDS_PER_WEEK; each friend still gets theirs', async () => {
    const ada = await member('ada.cap@example.com', 'Ada', 90);
    const fr: Who[] = [];
    for (const n of ['Efe', 'Funmi', 'Gbenga']) {
      const f = await member(`${n.toLowerCase()}.cap@example.com`, n, 1);
      await friends(ada, f, new Date(Date.now() - HOUR));
      fr.push(f);
    }
    expect(await bonus.sweep()).toBe(5);
    expect(await banked(ada)).toBe(10);
    for (const f of fr) expect(await banked(f)).toBe(5);
  });

  it('off when INVITE_BONUS_INTERESTS is 0', async () => {
    const ada = await member('ada.off@example.com', 'Ada', 60);
    const bayo = await member('bayo.off@example.com', 'Bayo', 0);
    await friends(ada, bayo);
    const cfg = ctx.app.get<AppConfig>(APP_CONFIG);
    cfg.plus.inviteBonus = 0;
    try {
      expect(await bonus.sweep()).toBe(0);
      expect((await ada.a.get('/invite').expect(200)).body.bonus).toBe(0);
    } finally {
      cfg.plus.inviteBonus = 5;
    }
  });

  it('the companion suggests bringing in a matchmaker friend to a recommender a week in, monthly; never in the review world', async () => {
    const SUNDAY = new Date('2027-03-14T12:00:00Z'); // no "how's it going?" check-in on Sundays
    const companion = ctx.app.get(CompanionService);
    const ayo = await member('ayo.mm@example.com', 'Ayo', 30);
    await ayo.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    await ctx.prisma.user.update({ where: { id: ayo.id }, data: { relationshipStatusAt: new Date(SUNDAY.getTime() - 8 * DAY) } });
    const res = await companion.checkIn(ayo.id, SUNDAY);
    expect(res.checkIn).toMatchObject({ key: 'invite:matchmaker:2027-03', kind: 'INVITE_MATCHMAKER', action: { href: '/invite?moment=matchmaker' } });

    await ctx.prisma.user.update({ where: { id: ayo.id }, data: { reviewDemo: true } });
    expect((await companion.checkIn(ayo.id, SUNDAY)).checkIn?.kind).not.toBe('INVITE_MATCHMAKER');
  });
});
