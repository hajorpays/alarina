import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
const P = { phone: '0803 920 0201', e164: '+2348039200201', name: 'Simisola' };
const F = { phone: '0803 920 0202', e164: '+2348039200202', name: 'Chiamaka' };

/** Keeping MyAlárinà for something real: community standards, and "Be open" earned by a vouch. */
describe('Conduct', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.OPEN_NEEDS_VOUCH = 'true';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.OPEN_NEEDS_VOUCH = 'false';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function active(who: typeof P) {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    const a = api(ctx, cookie);
    await onboard(ctx, cookie);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await a.post('/participants/me/activate').expect(200);
    return { a, id };
  }

  it('records agreeing to the community standards, once, with the time', async () => {
    const s = await active(P);
    expect((await s.a.get('/participants/me').expect(200)).body.standardsAgreed).toBe(false);
    expect((await s.a.post('/participants/me/standards').expect(200)).body.standardsAgreed).toBe(true);
    const first = (await ctx.prisma.participantProfile.findUniqueOrThrow({ where: { userId: s.id } })).standardsAgreedAt;
    await s.a.post('/participants/me/standards').expect(200);
    expect((await ctx.prisma.participantProfile.findUniqueOrThrow({ where: { userId: s.id } })).standardsAgreedAt).toEqual(first);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'participant.standards_agreed', actorUserId: s.id } })).toBe(1);
  });

  it('"Be open" waits for someone who knows you: a friend’s recommendation (or a circle)', async () => {
    const s = await active(P);
    expect((await s.a.get('/participants/me').expect(200)).body.canBeOpen).toBe(false);
    expect((await s.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(409)).body.code).toBe('OPEN_NEEDS_VOUCH');

    // A friend recommends her, and she accepts it.
    const friend = await signInNamed(ctx, F.phone, F.e164, F.name);
    const friendId = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: F.name } })).id;
    await ctx.prisma.recommendation.create({ data: { recommenderId: friendId, participantId: s.id, relationship: 'FRIEND', status: 'ACCEPTED', respondedAt: new Date() } });
    expect(friend).toBeTruthy();
    expect((await s.a.get('/participants/me').expect(200)).body.canBeOpen).toBe(true);
    await s.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
  });
});
