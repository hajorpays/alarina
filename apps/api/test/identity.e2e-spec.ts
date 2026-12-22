import { pair } from '../src/friends/friends.service';
import { api, createTestApp, resetDb, signInByEmail, type TestContext } from './helpers';

// Fictional people only.
const DAY = 86_400_000;

/** Levels and badges from your own actions only (ADR 0072). */
describe('Identity', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function member(email: string, name: string, status: 'SINGLE' | 'MARRIED' = 'SINGLE', joinedDaysAgo = 30) {
    const a = api(ctx, await signInByEmail(ctx, email));
    const id = (await a.get('/auth/me').expect(200)).body.id as string;
    await ctx.prisma.user.update({ where: { id }, data: { preferredName: name, relationshipStatus: status, createdAt: new Date(Date.now() - joinedDaysAgo * DAY) } });
    return { id, a };
  }

  it('a coordinator who vouched for 5 friends is a Trusted Alárinà; nothing comes from anyone else’s outcome', async () => {
    const ayo = await member('ayo.id@example.com', 'Ayo', 'MARRIED', 90);
    const circle = await ctx.prisma.circle.create({ data: { ownerId: ayo.id, name: 'Ayo’s Circle' } });
    const friends = [];
    for (const n of ['Bisi', 'Chidi', 'Dupe', 'Efe', 'Funmi']) {
      const f = await member(`${n.toLowerCase()}.id@example.com`, n, 'SINGLE', 20);
      await ctx.prisma.circleMember.create({ data: { circleId: circle.id, userId: f.id, status: 'ACTIVE', vouch: 'KNOWN_PERSONALLY', joinedAt: new Date() } });
      friends.push(f);
    }
    const view = (await ayo.a.get('/identity').expect(200)).body;
    expect(view.matchmaker).toMatchObject({ show: true, vouched: 5, largestCircle: 5, level: { key: 'TRUSTED_ALARINA' } });
    expect(view.matchmaker.levels.find((l: { key: string }) => l.key === 'CIRCLE_BUILDER')).toMatchObject({ earned: false, progress: [{ have: 5, need: 10 }] });
    // Married: no "vouched for by friends" badge, which is about being seen as a single.
    expect(view.badges.map((b: { key: string }) => b.key)).toEqual(['FOUNDING_MEMBER', 'BROUGHT_FRIENDS']);
    // A match between two members changes nothing.
    const before = JSON.stringify(view);
    const proposal = await ctx.prisma.introductionProposal.create({ data: { type: 'DIRECT_INTRODUCTION', status: 'CONFIRMED', pairKey: [friends[0]!.id, friends[1]!.id].sort().join(':'), activatedAt: new Date(), confirmedAt: new Date(), expiresAt: new Date(Date.now() + DAY) } });
    await ctx.prisma.conversation.create({ data: { kind: 'MATCH', proposalId: proposal.id, members: { create: [{ userId: friends[0]!.id }, { userId: friends[1]!.id }] } } });
    expect(JSON.stringify((await ayo.a.get('/identity').expect(200)).body)).toBe(before);

    // The singles: vouched for by one friend so far.
    const bisi = (await friends[0]!.a.get('/identity').expect(200)).body;
    expect(bisi.matchmaker.show).toBe(false);
    expect(bisi.badges.find((b: { key: string }) => b.key === 'VOUCHED_FOR')).toMatchObject({ earned: false, progress: { have: 1, need: 3 } });
  });

  it('friends who joined through you count toward Brought 3 friends in; older friends don’t', async () => {
    const ada = await member('ada.br@example.com', 'Ada', 'SINGLE', 60);
    for (const [i, n] of ['Gbenga', 'Halima', 'Ike'].entries()) {
      const f = await member(`${n.toLowerCase()}.br@example.com`, n, 'SINGLE', 5 + i);
      const joined = (await ctx.prisma.user.findUniqueOrThrow({ where: { id: f.id } })).createdAt;
      await ctx.prisma.friendship.create({ data: { ...pair(ada.id, f.id), askedById: ada.id, source: 'INVITE', status: 'ACCEPTED', acceptedAt: new Date(joined.getTime() + 3_600_000) } });
    }
    const old = await member('jide.br@example.com', 'Jide', 'SINGLE', 90); // joined before Ada
    await ctx.prisma.friendship.create({ data: { ...pair(ada.id, old.id), askedById: ada.id, source: 'INVITE', status: 'ACCEPTED', acceptedAt: new Date() } });
    const view = (await ada.a.get('/identity').expect(200)).body;
    expect(view.badges.find((b: { key: string }) => b.key === 'BROUGHT_FRIENDS')).toMatchObject({ earned: true, progress: { have: 3, need: 3 } });
  });

  it('the Love profile keeps only known answers, is yours only, and every question is optional', async () => {
    const ada = await member('ada.love@example.com', 'Ada');
    expect((await ada.a.get('/identity/love-profile').expect(200)).body).toEqual({});
    await ada.a.put('/identity/love-profile', { showLove: 'SURPRISES', weekend: 'EXPLORE' }).expect(200);
    await ada.a.put('/identity/love-profile', { showLove: 'NOT_AN_OPTION' }).expect(400);
    await ada.a.put('/identity/love-profile', { showLove: 'SURPRISES', weekend: 'EXPLORE', firstDate: 'BRUNCH', extra: 'x' }).expect(400);
    expect((await ada.a.get('/identity/love-profile').expect(200)).body).toEqual({ showLove: 'SURPRISES', weekend: 'EXPLORE' });
    const bisi = await member('bisi.love@example.com', 'Bisi');
    expect((await bisi.a.get('/identity/love-profile').expect(200)).body).toEqual({});
  });
});
