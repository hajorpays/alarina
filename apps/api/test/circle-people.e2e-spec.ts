import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 953 00${String(n).padStart(2, '0')}`,
  e164: `+23480395300${String(n).padStart(2, '0')}`,
  name,
});
const AY = p(1, 'Ayo'); // coordinator (married)
const W = p(2, 'Wuraola');
const M = p(3, 'Musa');
const N = p(4, 'Nnamdi');
const O = p(5, 'Oge'); // not in the circle
const S = p(6, 'Sade'); // support staff

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}
interface Entry {
  card: { userId: string };
  state: string;
  canLike: boolean;
  conversationId: string | null;
}

/** Fellow members, circle chats, reporting people, verified chats and Help (ADR 0053). */
describe('Circle members, circle chats, reports and help', () => {
  let ctx: TestContext;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    process.env.REQUIRE_ID_FOR_MESSAGING = 'true';
    process.env.REQUIRE_PHOTO = 'true';
    process.env.PLATFORM_PROPOSALS = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    process.env.REQUIRE_ID_FOR_MESSAGING = 'false';
    process.env.REQUIRE_PHOTO = 'false';
    process.env.PLATFORM_PROPOSALS = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  async function person(who: Person): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    return { cookie, a: api(ctx, cookie), id };
  }
  async function single(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    return w;
  }
  async function befriend(a: Who, b: Who) {
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await b.a.post('/friends/requests', { code }).expect(200);
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }
  const verify = async (who: Who) => {
    await who.a.post('/verification/start', { consent: true }).expect(200);
    await who.a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
  };
  /** Ayo runs a circle with Wuraola, Musa and Nnamdi. Oge is nobody's friend here. */
  async function setup() {
    const ay = await person(AY);
    await ay.a.put('/participants/me/relationship-status', { status: 'MARRIED' }).expect(200);
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    const n = await single(N, 'MAN');
    const o = await single(O, 'WOMAN');
    for (const f of [w, m, n]) await befriend(ay, f);
    const circle = (await ay.a.put('/circles/mine', { members: [w, m, n].map((f) => ({ userId: f.id, vouch: 'KNOWN_PERSONALLY' })) }).expect(200)).body.circle;
    for (const f of [w, m, n]) await f.a.post(`/circles/${circle.id}/invite/accept`).expect(200);
    return { ay, w, m, n, o, circleId: circle.id as string };
  }
  const people = async (who: Who, circleId: string) => (await who.a.get(`/circles/${circleId}/people`).expect(200)).body as { members: Entry[]; fresh: number };
  const entry = (list: { members: Entry[] }, id: string) => list.members.find((e) => e.card.userId === id);

  it('lists everyone shown in the circle to its members only, with where you stand', async () => {
    const { ay, w, m, n, o, circleId } = await setup();
    const forW = await people(w, circleId);
    expect(forW.members.map((e) => e.card.userId).sort()).toEqual([m.id, n.id].sort());
    expect(forW.members.every((e) => e.state === 'NEW' && e.canLike)).toBe(true);
    expect(forW.fresh).toBe(2);
    // Only the opposite gender: Musa sees Wuraola, never Nnamdi, and can't message him.
    const forM = await people(m, circleId);
    expect(forM.members.map((e) => e.card.userId)).toEqual([w.id]);
    expect(entry(forM, w.id)).toMatchObject({ state: 'NEW', canLike: true });
    await m.a.post(`/circles/${circleId}/people/${n.id}/message`).expect(404);
    // Not a member: a 404, whoever you are.
    await o.a.get(`/circles/${circleId}/people`).expect(404);
    await ay.a.get(`/circles/${circleId}/people`).expect(404);

    // A member who hides from the circle drops out of the list.
    await n.a.patch(`/circles/${circleId}/membership`, { showInCircle: false }).expect(200);
    expect(entry(await people(w, circleId), n.id)).toBeUndefined();
  });

  it("a circle's page loads for whoever may see it, and is a 404 for anyone else", async () => {
    const { ay, w, o, circleId } = await setup();
    const summary = (who: Who) => who.a.get(`/circles/${circleId}/summary`);
    expect((await summary(ay).expect(200)).body).toMatchObject({ circleId, yours: 'OWNER', ownerName: 'Ayo' });
    expect((await summary(w).expect(200)).body).toMatchObject({ yours: 'MEMBER' });
    // Private: a stranger can't tell it exists.
    await ay.a.put('/circles/mine', { visibility: 'PRIVATE' }).expect(200);
    await summary(o).expect(404);
    // A friend's circle that isn't private: visible, even before anyone asks.
    await ay.a.put('/circles/mine', { visibility: 'FRIENDS' }).expect(200);
    await summary(o).expect(404);
    await befriend(ay, o);
    expect((await summary(o).expect(200)).body).toMatchObject({ circleId, yours: null, name: expect.any(String) });
  });

  it('answered people leave Browse; a circle you have been all the way through leaves Discover', async () => {
    const { w, m, n, circleId } = await setup();
    await w.a.post(`/discover/${m.id}`, { circleId, action: 'INTERESTED' }).expect(200);
    await w.a.post(`/discover/${n.id}`, { circleId, action: 'NOT_NOW' }).expect(200);
    const list = await people(w, circleId);
    expect(entry(list, m.id)).toMatchObject({ state: 'INTERESTED', canLike: false });
    expect(entry(list, n.id)).toMatchObject({ state: 'NOT_NOW', canLike: false });
    expect(list.fresh).toBe(0);
    const d = (await w.a.get('/discover').expect(200)).body;
    expect(d.passes.find((x: { circleId: string }) => x.circleId === circleId)).toBeUndefined();
    expect(d.cards.filter((c: { circleId: string | null }) => c.circleId === circleId)).toEqual([]);
  });

  it('members message each other once verified; outsiders cannot, and leaving ends the chat', async () => {
    const { w, n, o, circleId } = await setup();
    await o.a.post(`/circles/${circleId}/people/${w.id}/message`).expect(404);
    await w.a.post(`/circles/${circleId}/people/${o.id}/message`).expect(404);
    await w.a.post(`/circles/${circleId}/people/${w.id}/message`).expect(404);

    const { conversationId } = (await w.a.post(`/circles/${circleId}/people/${n.id}/message`).expect(200)).body;
    expect((await n.a.post(`/circles/${circleId}/people/${w.id}/message`).expect(200)).body.conversationId).toBe(conversationId);
    await w.a.post(`/conversations/${conversationId}/agree`).expect(200);
    // ADR 0053: every chat needs a verified ID to send; reading still works.
    expect((await w.a.get(`/conversations/${conversationId}/messages`).expect(200)).body).toMatchObject({ needsVerification: true, canSend: false });
    await w.a.post(`/conversations/${conversationId}/messages`, { text: 'Hi from the circle' }).expect(403);
    await verify(w);
    await w.a.post(`/conversations/${conversationId}/messages`, { text: 'Hi from the circle' }).expect(201);

    // Photos and videos wait until both say yes (keeps unsolicited photos out); "after viewing" is
    // off here, so the chat keeps its history.
    const upload = (who: Who) =>
      ctx.http().post(`/api/v1/conversations/${conversationId}/media?kind=PHOTO`).set(H).set('Cookie', who.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg());
    expect((await w.a.get(`/conversations/${conversationId}/messages`).expect(200)).body).toMatchObject({ disappearSeconds: 0, photos: { required: true, mine: false, theirs: false } });
    expect((await upload(w).expect(409)).body.code).toBe('PHOTOS_NOT_AGREED');
    await w.a.put(`/conversations/${conversationId}/photos`, { allow: true }).expect(204);
    await upload(w).expect(409); // still waiting for Nnamdi
    expect((await n.a.get(`/conversations/${conversationId}/messages`).expect(200)).body.photos).toEqual({ required: true, mine: false, theirs: true });
    await n.a.put(`/conversations/${conversationId}/photos`, { allow: true }).expect(204);
    await upload(w).expect(201);
    await o.a.put(`/conversations/${conversationId}/photos`, { allow: true }).expect(404);

    const [summary] = (await n.a.get('/conversations').expect(200)).body;
    expect(summary).toMatchObject({ id: conversationId, kind: 'CIRCLE', memberId: w.id, circleId, name: 'Wuraola', friendId: null, introductionId: null });
    expect(entry(await people(w, circleId), n.id)).toMatchObject({ state: 'CHATTING', conversationId });
    // Someone you've written to doesn't come round again in Discover.
    const forN = (await n.a.get('/discover').expect(200)).body.cards.map((c: { userId: string }) => c.userId);
    expect(forN).not.toContain(w.id);
    await o.a.get(`/conversations/${conversationId}/messages`).expect(404);

    await n.a.post(`/circles/${circleId}/leave`).expect(200);
    expect((await w.a.get(`/conversations/${conversationId}/messages`).expect(200)).body).toMatchObject({ state: 'ENDED', canSend: false });
    await w.a.post(`/conversations/${conversationId}/messages`, { text: 'Still there?' }).expect(409);
  });

  it('friend chats need a verified ID too', async () => {
    const { ay, w } = await setup();
    const { conversationId } = (await w.a.post(`/conversations/friends/${ay.id}`).expect(200)).body;
    await w.a.post(`/conversations/${conversationId}/agree`).expect(200);
    await w.a.post(`/conversations/${conversationId}/messages`, { text: 'Thanks for the circle' }).expect(403);
    await verify(w);
    await w.a.post(`/conversations/${conversationId}/messages`, { text: 'Thanks for the circle' }).expect(201);
  });

  it('you can report a fellow member, a friend or your coordinator, but nobody else', async () => {
    const { ay, w, m, o, circleId } = await setup();
    await w.a.post('/reports', { userId: m.id, category: 'HARASSMENT', details: 'Rude in person', block: true }).expect(201);
    const r = await ctx.prisma.report.findFirstOrThrow({ where: { reporterId: w.id } });
    expect(r).toMatchObject({ reportedUserId: m.id, conversationId: null, proposalId: null });
    expect(r.detailsEncrypted).not.toContain('Rude');
    // The block hides them from each other in the circle, and they can't open a chat.
    expect(entry(await people(m, circleId), w.id)).toBeUndefined();
    expect(entry(await people(w, circleId), m.id)).toBeUndefined();
    await m.a.post(`/circles/${circleId}/people/${w.id}/message`).expect(404);
    expect((await w.a.get('/blocks').expect(200)).body[0]).toMatchObject({ label: 'Musa' });

    // Your coordinator (and friend): fine. A stranger: a 404 that says nothing.
    await w.a.post('/reports', { userId: ay.id, category: 'OTHER' }).expect(201);
    await w.a.post('/reports', { userId: o.id, category: 'OTHER' }).expect(404);
    await o.a.post('/reports', { userId: w.id, category: 'OTHER' }).expect(404);
  });

  it('Help: a member writes, support replies, the member sees it; nobody else can read it', async () => {
    const { w, o } = await setup();
    const t = (await w.a.post('/help/requests', { topic: 'SAFETY', message: 'Someone keeps messaging me after I said no', via: 'COMPANION' }).expect(201)).body;
    expect(t).toMatchObject({ topic: 'SAFETY', via: 'COMPANION', status: 'OPEN', unread: false });
    expect(t.messages).toEqual([expect.objectContaining({ fromTeam: false, text: 'Someone keeps messaging me after I said no' })]);
    const row = await ctx.prisma.helpMessage.findFirstOrThrow();
    expect(row.bodyEncrypted).not.toContain('messaging');
    await w.a.post('/help/requests', { topic: 'NOPE', message: 'x x' }).expect(400);
    await o.a.get(`/help/requests/${t.id}`).expect(404);
    await o.a.post(`/help/requests/${t.id}/messages`, { message: 'hi' }).expect(404);
    // Members can't reach the support queue.
    await w.a.get('/admin/help').expect(403);

    const sCookie = await signInNamed(ctx, S.phone, S.e164, S.name);
    const sId = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: S.name } })).id;
    await ctx.prisma.userRole.create({ data: { userId: sId, role: 'SUPPORT_AGENT' } });
    const s = api(ctx, sCookie);
    const queue = (await s.get('/admin/help').expect(200)).body;
    expect(queue).toEqual([expect.objectContaining({ id: t.id, memberName: 'Wuraola', status: 'OPEN' })]);
    // First name only: no contact details reach the queue.
    expect(JSON.stringify(queue)).not.toContain('0803');
    const replied = (await s.post(`/admin/help/${t.id}/reply`, { message: 'Thank you for telling us. We are looking into it today.' }).expect(200)).body;
    expect(replied.status).toBe('ANSWERED');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'help.viewed', actorUserId: sId } })).toBeGreaterThan(0);

    expect((await w.a.get('/help/requests/unread').expect(200)).body).toEqual({ unread: 1 });
    const back = (await w.a.get(`/help/requests/${t.id}`).expect(200)).body;
    expect(back.messages.at(-1)).toMatchObject({ fromTeam: true, text: 'Thank you for telling us. We are looking into it today.' });
    // The team is never named to the member.
    expect(JSON.stringify(back)).not.toContain('Sade');
    expect((await w.a.get('/help/requests/unread').expect(200)).body).toEqual({ unread: 0 });
    await w.a.post(`/help/requests/${t.id}/messages`, { message: 'Thank you' }).expect(200);
    expect((await s.get('/admin/help?status=OPEN').expect(200)).body[0]).toMatchObject({ id: t.id, messages: 3 });
    expect((await w.a.post(`/help/requests/${t.id}/close`).expect(200)).body.status).toBe('CLOSED');
  });
});
