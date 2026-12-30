import { api, createTestApp, resetDb, signInNamed, type TestContext } from './helpers';
import { FriendIntroductionsService } from '../src/friend-introductions/friend-introductions.service';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 978 10${String(n).padStart(2, '0')}`,
  e164: `+23480397810${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Ayo'); // introduces
const B = p(2, 'Bisi'); // chatting with Ayo
const F = p(3, 'Funmi'); // Ayo's friend, introduced to Bisi
const S = p(4, 'Segun'); // a stranger

type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
}
const DAY = 86_400_000;

/** Introduce a Friend (ADR 0080). */
describe('Introduce a Friend', () => {
  let ctx: TestContext;
  jest.setTimeout(120_000);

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
    return { a: api(ctx, cookie), id };
  }
  async function befriend(x: Who, y: Who) {
    const { code } = (await x.a.get('/friends/code').expect(200)).body;
    await y.a.post('/friends/requests', { code }).expect(200);
    const req = (await x.a.get('/friends/requests').expect(200)).body.find((r: { userId: string }) => r.userId === y.id);
    await x.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }
  /** Ayo is friends with Bisi and Funmi, who don't know each other; Ayo and Bisi have a friend chat. */
  async function setup() {
    const [a, b, f, s] = [await person(A), await person(B), await person(F), await person(S)];
    await befriend(a, b);
    await befriend(a, f);
    const convId = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body.conversationId as string;
    await a.a.post(`/conversations/${convId}/agree`).expect(200);
    return { a, b, f, s, convId };
  }

  it('Bisi says Sure before Funmi is named or asked; then Funmi gets a labelled request', async () => {
    const { a, b, f, convId } = await setup();
    const picks = (await a.a.get(`/conversations/${convId}/introductions/candidates`).expect(200)).body;
    expect(picks).toEqual([{ userId: f.id, name: 'Funmi' }]);

    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    expect(intro).toMatchObject({ mine: true, state: 'SENT', canAnswer: false, friend: { userId: f.id, name: 'Funmi' }, to: 'Bisi' });

    // A card in the chat; Bisi doesn't see who it is yet.
    const chat = (await b.a.get(`/conversations/${convId}/messages`).expect(200)).body;
    expect(chat.messages.at(-1)).toMatchObject({ kind: 'INTRODUCTION', text: intro.id, mine: false });
    const theirs = (await b.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0];
    expect(theirs).toMatchObject({ mine: false, state: 'ASKED', canAnswer: true, friend: null, introducer: 'Ayo' });
    // Nothing has reached Funmi.
    expect((await f.a.get('/friends/requests').expect(200)).body).toEqual([]);
    // Only Bisi answers.
    await a.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(404);

    const sure = (await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(201)).body;
    expect(sure).toMatchObject({ state: 'SENT', canAnswer: false, friend: null });
    const reqs = (await f.a.get('/friends/requests').expect(200)).body;
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ userId: b.id, name: 'Bisi', introducedBy: 'Ayo', mutualFriends: 1 });

    // Funmi accepts: both now see the friend's name on the card.
    await f.a.post(`/friends/requests/${reqs[0].id}/respond`, { accept: true }).expect(204);
    const done = (await b.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0];
    expect(done).toMatchObject({ state: 'FRIENDS', friend: { userId: f.id, name: 'Funmi' } });
    expect((await a.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('FRIENDS');
    // They're friends now, so Funmi is no longer offered.
    expect((await a.a.get(`/conversations/${convId}/introductions/candidates`).expect(200)).body).toEqual([]);
  });

  it("a no from Funmi reads exactly like no answer, and ends after 14 days", async () => {
    const { a, b, f, convId } = await setup();
    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(201);
    const req = (await f.a.get('/friends/requests').expect(200)).body[0];
    await f.a.post(`/friends/requests/${req.id}/respond`, { accept: false }).expect(204);
    // Still "waiting" to Ayo and Bisi: a no is never shown.
    expect((await a.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('SENT');
    expect((await b.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('SENT');

    // 14 days on, it ends for both, the same as for an unanswered request.
    await ctx.prisma.friendIntroduction.update({ where: { id: intro.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await ctx.app.get(FriendIntroductionsService).sweep();
    expect((await a.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0]).toMatchObject({ state: 'ENDED' });
  });

  it('an unanswered request is withdrawn after 14 days', async () => {
    const { a, b, f, convId } = await setup();
    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(201);
    expect((await f.a.get('/friends/requests').expect(200)).body).toHaveLength(1);
    await ctx.prisma.friendIntroduction.update({ where: { id: intro.id }, data: { endsAt: new Date(Date.now() - DAY) } });
    await ctx.app.get(FriendIntroductionsService).sweep();
    expect((await f.a.get('/friends/requests').expect(200)).body).toEqual([]);
    expect((await b.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('ENDED');
  });

  it('No thanks sends nothing to Funmi', async () => {
    const { a, b, f, convId } = await setup();
    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    const no = (await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: false }).expect(201)).body;
    expect(no).toMatchObject({ state: 'ENDED', friend: null });
    expect((await f.a.get('/friends/requests').expect(200)).body).toEqual([]);
    // Ayo can't tell Bisi said no: still waiting until the 14 days are up.
    expect((await a.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('SENT');
    await ctx.prisma.friendIntroduction.update({ where: { id: intro.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    expect((await a.a.get(`/conversations/${convId}/introductions`).expect(200)).body[0].state).toBe('ENDED');
  });

  it('a block between Bisi and Funmi quietly sends nothing, and nobody is told', async () => {
    const { a, b, f, convId } = await setup();
    await ctx.prisma.block.create({ data: { blockerId: f.id, blockedId: b.id } });
    // Ayo can still make it: the block isn't revealed.
    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    const sure = (await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(201)).body;
    expect(sure.state).toBe('SENT');
    expect((await f.a.get('/friends/requests').expect(200)).body).toEqual([]);
  });

  it('refuses strangers, non-friends, people already friends, and duplicates', async () => {
    const { a, b, f, s, convId } = await setup();
    // Segun isn't Ayo's friend, and isn't in the chat.
    await a.a.post(`/conversations/${convId}/introductions`, { friendId: s.id }).expect(404);
    await s.a.get(`/conversations/${convId}/introductions`).expect(404);
    await s.a.get(`/conversations/${convId}/introductions/candidates`).expect(404);
    await s.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(404);
    // Not the person in the chat, and not yourself.
    await a.a.post(`/conversations/${convId}/introductions`, { friendId: b.id }).expect(422);
    await a.a.post(`/conversations/${convId}/introductions`, { friendId: a.id }).expect(422);

    const intro = (await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(201)).body;
    await s.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(404);
    // One at a time for the same two people, from either side.
    await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(409);
    const convF = (await a.a.post(`/conversations/friends/${f.id}`).expect(200)).body.conversationId as string;
    await a.a.post(`/conversations/${convF}/agree`).expect(200);
    await a.a.post(`/conversations/${convF}/introductions`, { friendId: b.id }).expect(409);

    await b.a.post(`/friend-introductions/${intro.id}/respond`, { sure: true }).expect(201);
    const req = (await f.a.get('/friends/requests').expect(200)).body[0];
    await f.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
    await ctx.app.get(FriendIntroductionsService).sweep();
    // Friends already: refused.
    await a.a.post(`/conversations/${convId}/introductions`, { friendId: f.id }).expect(422);
  });
});
