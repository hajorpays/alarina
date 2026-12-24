import { APP_CONFIG, type AppConfig } from '../src/config/env';
import { CryptoService } from '../src/crypto/crypto.service';
import { api, createTestApp, resetDb, signInNamed, tokenFromLink, type TestContext } from './helpers';

// All people and numbers are fictional.
const p = (n: number, name: string) => ({
  phone: `0803 930 01${String(n).padStart(2, '0')}`,
  e164: `+23480393001${String(n).padStart(2, '0')}`,
  name,
});
const ADA = p(1, 'Adaeze');
const BAYO = p(2, 'Bayo');
const CHIDI = p(3, 'Chidi'); // a friend they share
const DAPO = p(4, 'Dapo'); // nobody to Ada

type Api = ReturnType<typeof api>;

describe('Friend requests show who is asking; app link files', () => {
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

  async function person(who: { phone: string; e164: string; name: string }): Promise<{ a: Api; id: string }> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { a: api(ctx, cookie), id };
  }

  async function befriend(x: { a: Api; id: string }, y: { a: Api; id: string }): Promise<void> {
    const { code } = (await x.a.get('/friends/code').expect(200)).body;
    await y.a.post('/friends/requests', { code }).expect(200);
    const req = (await x.a.get('/friends/requests').expect(200)).body.find((r: { userId: string }) => r.userId === y.id);
    await x.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }

  it('a request carries the asker’s photo and the friends you share, and their main photo opens', async () => {
    const [ada, bayo, chidi, dapo] = [await person(ADA), await person(BAYO), await person(CHIDI), await person(DAPO)];
    await befriend(ada, chidi);
    await befriend(bayo, chidi);

    // Before asking, Bayo's photo is closed to Ada.
    await ada.a.get(`/people/${bayo.id}/photos/0`).expect(404);

    const { code } = (await ada.a.get('/friends/code').expect(200)).body;
    await bayo.a.post('/friends/requests', { code }).expect(200);
    const [req] = (await ada.a.get('/friends/requests').expect(200)).body;
    expect(req).toMatchObject({ userId: bayo.id, name: 'Bayo', photo: true, mutualFriends: 1 });
    expect(req.memberSince).toMatch(/^\d{4}-\d{2}-01$/);

    // While the request waits Ada sees who is asking: the main photo only.
    await ada.a.get(`/people/${bayo.id}/photos/0`).expect(200);
    await ada.a.get(`/people/${bayo.id}/photos/1`).expect(404);
    // The asker learns nothing new: Ada hasn't asked Bayo.
    await bayo.a.get(`/people/${ada.id}/photos/0`).expect(404);
    // Someone unrelated still can't.
    await dapo.a.get(`/people/${bayo.id}/photos/0`).expect(404);

    // Turned down: closed again.
    await ada.a.post(`/friends/requests/${req.id}/respond`, { accept: false }).expect(204);
    await ada.a.get(`/people/${bayo.id}/photos/0`).expect(404);
  });

  it('a friend’s private invite link makes you friends at once, once; Undo unfriends', async () => {
    const [ada, bayo, dapo] = [await person(ADA), await person(BAYO), await person(DAPO)];
    const make = async (body: Record<string, unknown>) =>
      tokenFromLink((await ada.a.post('/nominations', { nomineeName: 'Bayo', relationship: 'FRIEND', ...body }).expect(201)).body.share.link as string);
    const token = await make({ channel: 'LINK' });

    // Your own link does nothing for you.
    await ada.a.post('/invitations/open', { token }).expect(404);
    expect((await bayo.a.post('/invitations/open', { token }).expect(200)).body).toEqual({ kind: 'FRIEND', friendId: ada.id, name: 'Adaeze' });
    expect((await ada.a.get('/circles/friends').expect(200)).body.map((f: { userId: string }) => f.userId)).toEqual([bayo.id]);
    // Opening it again is harmless; nobody else can use it.
    expect((await bayo.a.post('/invitations/open', { token }).expect(200)).body.kind).toBe('FRIEND');
    await dapo.a.post('/invitations/open', { token }).expect(404);

    // Undo.
    await bayo.a.del(`/friends/${ada.id}`).expect(204);
    expect((await ada.a.get('/circles/friends').expect(200)).body).toEqual([]);

    // An email invite only opens for the address it went to: a forwarded one is refused.
    await ada.a.post('/nominations', { nomineeName: 'Bayo', relationship: 'FRIEND', channel: 'EMAIL', email: 'someone.private@example.com', hideMyName: true }).expect(201);
    const emailed = 'e'.repeat(43);
    const inv = await ctx.prisma.invitation.findFirstOrThrow({ where: { channel: 'EMAIL' } });
    await ctx.prisma.invitation.update({ where: { id: inv.id }, data: { tokenHash: ctx.app.get(CryptoService).sha256(emailed) } });
    await dapo.a.post('/invitations/open', { token: emailed }).expect(404);
    expect((await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe('PENDING');
  });

  it('serves the Apple app link file with the team id, and 404s without one', async () => {
    const config = ctx.app.get<AppConfig>(APP_CONFIG);
    const apple = config.apple as { teamId?: string | null };
    const before = apple.teamId;
    try {
      apple.teamId = 'ABCDE12345';
      const res = await ctx.http().get('/api/v1/app-links/apple').expect(200);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      const ids = JSON.stringify(res.body);
      expect(ids).toContain('ABCDE12345.ng.alarina.app');
      expect(ids).toContain('/i/*');

      apple.teamId = null;
      await ctx.http().get('/api/v1/app-links/apple').expect(404);
    } finally {
      apple.teamId = before;
    }
  });
});
