import { pair } from '../src/friends/friends.service';
import { ReferralsService } from '../src/plus/referrals.service';
import { api, createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

// Fictional people only.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A Monday, 10:00 in Lagos (09:00 UTC): the day rewards go out. */
const MONDAY = new Date('2027-03-08T09:00:00Z');
const TUESDAY = new Date(MONDAY.getTime() + DAY);

interface Who {
  id: string;
  a: ReturnType<typeof api>;
}

/** Bring a friend, both get a few days of Plus (ADR 0066). */
describe('Plus: referrals', () => {
  let ctx: TestContext;
  let referrals: ReferralsService;
  jest.setTimeout(180_000);

  const ENV = { PAYWALL_ENABLED: 'true', PAYMENT_PROVIDER: 'mock', REFERRALS_ENABLED: 'true', REFERRAL_REWARD_DAYS: '2', REFERRAL_REWARDS_PER_YEAR: '2' };
  beforeAll(async () => {
    Object.assign(process.env, ENV);
    ctx = await createTestApp();
    referrals = ctx.app.get(ReferralsService);
  });
  afterAll(async () => {
    for (const k of Object.keys(ENV)) delete process.env[k];
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  /** A member who joined `joinedDaysAgo` days before MONDAY and finished setup the same day. */
  async function member(email: string, name: string, joinedDaysAgo: number): Promise<Who> {
    const cookie = await signInByEmail(ctx, email);
    const a = api(ctx, cookie);
    const id = (await a.get('/auth/me').expect(200)).body.id as string;
    const joined = new Date(MONDAY.getTime() - joinedDaysAgo * DAY);
    await ctx.prisma.user.update({ where: { id }, data: { preferredName: name, createdAt: joined, relationshipStatus: 'SINGLE', relationshipStatusAt: joined } });
    return { id, a };
  }
  async function friends(a: Who, b: Who, at: Date): Promise<void> {
    await ctx.prisma.friendship.create({ data: { ...pair(a.id, b.id), askedById: a.id, source: 'INVITE', status: 'ACCEPTED', acceptedAt: at } });
  }
  const rewards = (userId: string) => ctx.prisma.entitlement.findMany({ where: { userId, source: 'REFERRAL' } });

  it('a friend who joined through you and has been set up a week: both get 2 days, once, on a Monday', async () => {
    const ada = await member('ada.ref@example.com', 'Ada', 60);
    const bayo = await member('bayo.ref@example.com', 'Bayo', 8);
    await friends(ada, bayo, new Date(MONDAY.getTime() - 8 * DAY + HOUR));

    expect(await referrals.sweep(TUESDAY)).toBe(0); // only Mondays
    expect(await referrals.sweep(MONDAY)).toBe(2);
    expect(await referrals.sweep(MONDAY)).toBe(0); // each reward once

    for (const who of [ada, bayo]) {
      const [r] = await rewards(who.id);
      if (!r) throw new Error("no reward");
      expect(r.endsAt.getTime() - r.startsAt.getTime()).toBe(2 * DAY);
    }
    // The reward carries no name: nothing about the other person is on it.
    const [r] = await rewards(ada.id);
    if (!r) throw new Error("no reward");
    expect(r.plan).toBeNull();
    expect(r.externalRef).not.toContain('Bayo');
  });

  it('nothing before a week of setup, for friends made long after joining, or for the earlier member', async () => {
    const ada = await member('ada.wait@example.com', 'Ada', 60);
    const new3 = await member('chidi.new@example.com', 'Chidi', 3); // set up 3 days: too soon
    await friends(ada, new3, new Date(MONDAY.getTime() - 3 * DAY + HOUR));
    const old = await member('dupe.old@example.com', 'Dupe', 40); // friends a month after joining
    await friends(ada, old, new Date(MONDAY.getTime() - 10 * DAY));
    expect(await referrals.sweep(MONDAY)).toBe(0);
    expect(await rewards(ada.id)).toHaveLength(0);
  });

  it('the referrer gets at most REFERRAL_REWARDS_PER_YEAR; the friends still get theirs', async () => {
    const ada = await member('ada.cap@example.com', 'Ada', 90);
    const names = ['Efe', 'Funmi', 'Gbenga'];
    const fr: Who[] = [];
    for (const [i, n] of names.entries()) {
      const f = await member(`${n.toLowerCase()}.cap@example.com`, n, 10 + i);
      await friends(ada, f, new Date(MONDAY.getTime() - (10 + i) * DAY + HOUR));
      fr.push(f);
    }
    expect(await referrals.sweep(MONDAY)).toBe(3 + 2);
    expect(await rewards(ada.id)).toHaveLength(2);
    for (const f of fr) expect(await rewards(f.id)).toHaveLength(1);
  });

  it('a reward runs on after Plus they already have', async () => {
    const ada = await member('ada.paid@example.com', 'Ada', 60);
    const bayo = await member('bayo.paid@example.com', 'Bayo', 8);
    await friends(ada, bayo, new Date(MONDAY.getTime() - 8 * DAY + HOUR));
    const paidEnd = new Date(MONDAY.getTime() + 20 * DAY);
    await ctx.prisma.entitlement.create({ data: { userId: ada.id, source: 'MOCK', plan: 'monthly', startsAt: new Date(MONDAY.getTime() - 10 * DAY), endsAt: paidEnd, externalRef: 'mock:ada' } });
    await referrals.sweep(MONDAY);
    const [r] = await rewards(ada.id);
    if (!r) throw new Error("no reward");
    expect(r.startsAt.getTime()).toBe(paidEnd.getTime());
  });

  it('the app is told how many days a referral gives', async () => {
    const ada = await member('ada.status@example.com', 'Ada', 60);
    expect((await ada.a.get('/plus').expect(200)).body.referralDays).toBe(2);
  });
});

describe('Plus: referrals switched off', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);
  beforeAll(async () => {
    process.env.PAYWALL_ENABLED = 'true';
    process.env.PAYMENT_PROVIDER = 'mock';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    delete process.env.PAYWALL_ENABLED;
    delete process.env.PAYMENT_PROVIDER;
    await ctx.app.close();
  });

  it('gives nothing and tells the app 0', async () => {
    await resetDb(ctx);
    expect(await ctx.app.get(ReferralsService).sweep(MONDAY)).toBe(0);
    const a = api(ctx, await signInByEmail(ctx, 'off.ref@example.com'));
    expect((await a.get('/plus').expect(200)).body.referralDays).toBe(0);
  });
});
