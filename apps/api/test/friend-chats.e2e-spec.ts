import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 910 00${String(n).padStart(2, '0')}`,
  e164: `+23480391000${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Adaku');
const B = p(2, 'Bisi');
const C = p(3, 'Chinedu'); // not a friend

type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
  cookie: string;
}

/** Chats between mutual friends (ADR 0036). */
describe('Friend chats', () => {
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

  async function person(who: Person): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { a: api(ctx, cookie), id, cookie };
  }

  async function befriend(x: Who, y: Who) {
    const { code } = (await x.a.get('/friends/code').expect(200)).body;
    await y.a.post('/friends/requests', { code }).expect(200);
    const req = (await x.a.get('/friends/requests').expect(200)).body.find((r: { userId: string }) => r.userId === y.id);
    await x.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }

  it('opens only between friends, and only the two of them can read it', async () => {
    const [a, b, c] = [await person(A), await person(B), await person(C)];
    // Not friends yet: a 404 that says nothing about whether they know each other.
    await a.a.post(`/conversations/friends/${b.id}`).expect(404);
    await befriend(a, b);
    // A pending request isn't friendship.
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await c.a.post('/friends/requests', { code }).expect(200);
    await c.a.post(`/conversations/friends/${a.id}`).expect(404);

    const { conversationId } = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body;
    // Either side gets the same chat.
    expect((await b.a.post(`/conversations/friends/${a.id}`).expect(200)).body.conversationId).toBe(conversationId);

    await a.a.post(`/conversations/${conversationId}/agree`).expect(200);
    await a.a.post(`/conversations/${conversationId}/messages`, { text: 'Lunch on Saturday?' }).expect(201);

    const list = (await b.a.get('/conversations').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: conversationId, kind: 'FRIEND', friendId: a.id, introductionId: null, name: 'Adaku', unread: 1 });
    // Someone else can't read it or post to it.
    await c.a.get(`/conversations/${conversationId}/messages`).expect(404);
    await c.a.post(`/conversations/${conversationId}/messages`, { text: 'hi' }).expect(404);
  });

  it('ends when they stop being friends and picks up again if they become friends again', async () => {
    const [a, b] = [await person(A), await person(B)];
    await befriend(a, b);
    const { conversationId } = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body;
    await a.a.post(`/conversations/${conversationId}/agree`).expect(200);
    await a.a.del(`/friends/${b.id}`).expect(204);
    const view = (await b.a.get(`/conversations/${conversationId}/messages`).expect(200)).body;
    expect(view).toMatchObject({ state: 'ENDED', canSend: false });
    await a.a.post(`/conversations/${conversationId}/messages`, { text: 'still there?' }).expect(409);
    await a.a.post(`/conversations/friends/${b.id}`).expect(404);
    await befriend(b, a);
    expect((await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body.conversationId).toBe(conversationId);
    await a.a.post(`/conversations/${conversationId}/messages`, { text: 'Welcome back' }).expect(201);
  });

  it('blocking hides the chat for both, ends the friendship and can be reported', async () => {
    const [a, b] = [await person(A), await person(B)];
    await befriend(a, b);
    const { conversationId } = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body;
    await b.a.post(`/conversations/${conversationId}/agree`).expect(200);
    await b.a.post(`/conversations/${conversationId}/messages`, { text: 'Something unkind' }).expect(201);
    const receipt = (await a.a.post('/reports', { conversationId, category: 'HARASSMENT', block: true }).expect(201)).body;
    expect(receipt).toHaveProperty('id');
    const report = await ctx.prisma.report.findFirstOrThrow({ where: { reporterId: a.id } });
    expect(report).toMatchObject({ reportedUserId: b.id, conversationId, proposalId: null, evidenceCount: 1 });

    expect((await b.a.get(`/conversations/${conversationId}/messages`).expect(200)).body).toMatchObject({ state: 'UNAVAILABLE', messages: [] });
    expect((await a.a.get('/circles/friends').expect(200)).body).toHaveLength(0);
    await b.a.post(`/conversations/friends/${a.id}`).expect(404);
    // The blocked list shows the friend's name: you knew it.
    expect((await a.a.get('/blocks').expect(200)).body[0]).toMatchObject({ label: 'Bisi' });
    // Only a member of the chat can report from it.
    const c = await person(C);
    await c.a.post('/reports', { conversationId, category: 'HARASSMENT' }).expect(404);
    await c.a.post('/reports', { category: 'HARASSMENT' }).expect(400);
  });

  it("shows a friend's main photo in your chat, and only there", async () => {
    const [a, b, c] = [await person(A), await person(B), await person(C)];
    await onboard(ctx, b.cookie);
    await b.a.post('/participants/me/activate').expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', b.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    // They share their photo (a separate consent).
    await b.a.patch('/privacy/disclosure-permissions', { PHOTO: 'AFTER_MUTUAL' }).expect(200);
    await befriend(a, b);
    const { conversationId } = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body;
    const res = await a.a.get(`/conversations/${conversationId}/photo`).expect(200);
    expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    expect(res.headers['cache-control']).toMatch(/no-store/);
    // Not in the chat: nothing.
    await c.a.get(`/conversations/${conversationId}/photo`).expect(404);
    // Once they're no longer friends, the photo goes with the chat.
    await a.a.del(`/friends/${b.id}`).expect(204);
    await a.a.get(`/conversations/${conversationId}/photo`).expect(404);
  });
});
