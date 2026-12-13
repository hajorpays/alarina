import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { ChatActionsService } from '../src/conversations/chat-actions.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, H, resetDb, signInNamed, type TestContext } from './helpers';
import { mp4 } from './jpeg-fixtures';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Amaka');
const B = p(2, 'Bayo');
const C = p(3, 'Chika'); // outside the chat
const R = p(4, 'Remi'); // safety reviewer

type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
  cookie: string;
}

/** Photos, videos, voice notes, view-once, screenshots, delete, stars, reactions, timers (ADR 0052). */
describe('Rich chats', () => {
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

  /** Amaka and Bayo, friends with a chat both have agreed to. */
  async function chat() {
    const [a, b, c] = [await person(A), await person(B), await person(C)];
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await b.a.post('/friends/requests', { code }).expect(200);
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((r: { userId: string }) => r.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
    const { conversationId: id } = (await a.a.post(`/conversations/friends/${b.id}`).expect(200)).body;
    await a.a.post(`/conversations/${id}/agree`).expect(200);
    await b.a.post(`/conversations/${id}/agree`).expect(200);
    return { a, b, c, id: id as string };
  }

  const upload = (who: Who, id: string, kind: string, body: Buffer, type: string, query = '') =>
    ctx
      .http()
      .post(`/api/v1/conversations/${id}/media?kind=${kind}${query}`)
      .set(H)
      .set('Cookie', who.cookie)
      .set('Content-Type', type)
      .send(body);

  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- tests read the API's JSON loosely
  const messages = async (who: Who, id: string) => (await who.a.get(`/conversations/${id}/messages`).expect(200)).body.messages;

  it('a view-once photo opens once for the recipient, never for the sender or outsiders, then is deleted', async () => {
    const { a, b, c, id } = await chat();
    const sent = (await upload(a, id, 'PHOTO', fakeJpeg(), 'image/jpeg').expect(201)).body;
    expect(sent).toMatchObject({ kind: 'PHOTO', text: '', media: { viewOnce: true, state: 'SENT', mime: 'image/jpeg', width: 640 } });
    // The sender can't replay it; outsiders can't reach it at all.
    await a.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(410);
    await c.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(404);

    expect((await messages(b, id))[0].media.state).toBe('READY');
    const res = await b.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(res.headers['cache-control']).toContain('no-store');
    // The sender sees that it was opened.
    expect((await messages(a, id))[0].media.state).toBe('OPENED');

    await b.a.post(`/conversations/${id}/messages/${sent.id}/closed`).expect(204);
    // One replay, soon after (ADR 0057); the sender is told. Then it's gone.
    expect((await messages(b, id))[0].media.state).toBe('REPLAY');
    await b.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(200);
    expect((await messages(a, id))[0].media.replayed).toBe(true);
    await b.a.post(`/conversations/${id}/messages/${sent.id}/closed`).expect(204);
    await b.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(410);
    expect((await messages(b, id))[0].media.state).toBe('GONE');
    const stored = await ctx.prisma.messageMedia.findUniqueOrThrow({ where: { messageId: sent.id } });
    expect(stored.data).toBeNull();
    expect(stored.purgedAt).not.toBeNull();
  });

  it('friends can keep a photo in the chat, stored encrypted', async () => {
    const { a, b, id } = await chat();
    const jpeg = fakeJpeg();
    const sent = (await upload(a, id, 'PHOTO', jpeg, 'image/jpeg', '&viewOnce=false').expect(201)).body;
    expect(sent.media).toMatchObject({ viewOnce: false, state: 'READY' });
    await b.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(200);
    await b.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(200);
    await a.a.get(`/conversations/${id}/messages/${sent.id}/media`).expect(200);
    const stored = await ctx.prisma.messageMedia.findUniqueOrThrow({ where: { messageId: sent.id } });
    expect(Buffer.from(stored.data!).includes(jpeg.subarray(0, 64))).toBe(false);
  });

  it('checks videos and voice notes from the file itself and strips where they were recorded', async () => {
    const { a, b, id } = await chat();
    const video = (await upload(a, id, 'VIDEO', mp4(12, 'vide'), 'video/mp4', '&viewOnce=false').expect(201)).body;
    expect(video.media).toMatchObject({ durationMs: 12_000, mime: 'video/mp4' });
    const file = (await b.a.get(`/conversations/${id}/messages/${video.id}/media`).buffer(true).expect(200)).body as Buffer;
    expect(file.toString('latin1')).not.toContain('udta');
    expect(file.toString('latin1')).toContain('free');

    const voice = (await upload(b, id, 'VOICE', mp4(40, 'soun'), 'audio/mp4').expect(201)).body;
    // Voice notes stay in the chat like text.
    expect(voice.media).toMatchObject({ viewOnce: false, durationMs: 40_000 });
    await a.a.get(`/conversations/${id}/messages/${voice.id}/media`).expect(200);

    // Too long, the wrong kind of file, or not what it claims to be.
    await upload(a, id, 'VIDEO', mp4(90, 'vide'), 'video/mp4').expect(422);
    await upload(a, id, 'VOICE', mp4(10, 'vide'), 'audio/mp4').expect(422);
    await upload(a, id, 'VIDEO', mp4(10, 'soun'), 'video/mp4').expect(422);
    await upload(a, id, 'PHOTO', Buffer.from('definitely not a photo'), 'image/jpeg').expect(422);
    await upload(a, id, 'PHOTO', mp4(10, 'vide'), 'video/mp4').expect(422);
  });

  it('replies, reactions and stars belong to the person who made them', async () => {
    const { a, b, c, id } = await chat();
    const first = (await a.a.post(`/conversations/${id}/messages`, { text: 'Are you coming on Saturday?' }).expect(201)).body;
    const reply = (await b.a.post(`/conversations/${id}/messages`, { text: 'Yes!', replyToId: first.id }).expect(201)).body;
    expect(reply.replyTo).toMatchObject({ id: first.id, mine: false, text: 'Are you coming on Saturday?' });
    // A reply can't point into another chat.
    await b.a.post(`/conversations/${id}/messages`, { text: 'x', replyToId: '00000000-0000-4000-8000-000000000000' }).expect(404);

    await b.a.put(`/conversations/${id}/messages/${first.id}/reaction`, { emoji: '❤️' }).expect(204);
    await b.a.put(`/conversations/${id}/messages/${first.id}/reaction`, { emoji: '🍆' }).expect(400);
    await c.a.put(`/conversations/${id}/messages/${first.id}/reaction`, { emoji: '❤️' }).expect(404);
    let mine = (await messages(a, id)).find((m: { id: string }) => m.id === first.id);
    expect(mine.reactions).toEqual([{ emoji: '❤️', count: 1, mine: false }]);
    await b.a.put(`/conversations/${id}/messages/${first.id}/reaction`, { emoji: null }).expect(204);
    mine = (await messages(a, id)).find((m: { id: string }) => m.id === first.id);
    expect(mine.reactions).toEqual([]);

    await a.a.post(`/conversations/${id}/messages/star`, { ids: [first.id, reply.id], starred: true }).expect(204);
    await c.a.post(`/conversations/${id}/messages/star`, { ids: [first.id], starred: true }).expect(404);
    const starred = (await a.a.get('/conversations/starred').expect(200)).body;
    expect(starred.map((s: { message: { id: string } }) => s.message.id).sort()).toEqual([first.id, reply.id].sort());
    expect(starred[0]).toMatchObject({ conversationId: id, name: 'Bayo', kind: 'FRIEND' });
    // Stars are private.
    expect((await b.a.get('/conversations/starred').expect(200)).body).toEqual([]);
    expect((await messages(b, id)).every((m: { starred: boolean }) => !m.starred)).toBe(true);
  });

  it('delete for me hides only your copy; delete for everyone is for your own recent messages', async () => {
    const { a, b, id } = await chat();
    const one = (await a.a.post(`/conversations/${id}/messages`, { text: 'one' }).expect(201)).body;
    const two = (await a.a.post(`/conversations/${id}/messages`, { text: 'two' }).expect(201)).body;
    const theirs = (await b.a.post(`/conversations/${id}/messages`, { text: 'three' }).expect(201)).body;

    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [one.id], forEveryone: false }).expect(204);
    expect((await messages(a, id)).map((m: { id: string }) => m.id)).not.toContain(one.id);
    expect((await messages(b, id)).find((m: { id: string }) => m.id === one.id).text).toBe('one');

    // Not someone else's message, and not one you've already hidden.
    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [theirs.id], forEveryone: true }).expect(409);
    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [one.id], forEveryone: true }).expect(404);

    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [two.id], forEveryone: true }).expect(204);
    const seen = (await messages(b, id)).find((m: { id: string }) => m.id === two.id);
    expect(seen).toMatchObject({ deleted: true, text: '' });

    // After 48 hours, only "delete for me".
    const old = (await a.a.post(`/conversations/${id}/messages`, { text: 'old' }).expect(201)).body;
    await ctx.prisma.message.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [old.id], forEveryone: true }).expect(409);
  });

  it('a screenshot is announced in the chat, once in a short while', async () => {
    const { a, b, c, id } = await chat();
    await b.a.post(`/conversations/${id}/screenshot`).expect(204);
    await b.a.post(`/conversations/${id}/screenshot`).expect(204);
    await c.a.post(`/conversations/${id}/screenshot`).expect(404);
    const shots = (await messages(a, id)).filter((m: { kind: string }) => m.kind === 'SCREENSHOT');
    expect(shots).toHaveLength(1);
    expect(shots[0].mine).toBe(false);
    // Nobody can delete or star the notice.
    await b.a.post(`/conversations/${id}/messages/delete`, { ids: [shots[0].id], forEveryone: true }).expect(409);
  });

  it('disappearing messages go for everyone after the timer', async () => {
    const { a, b, id } = await chat();
    await a.a.post(`/conversations/${id}/messages`, { text: 'before' }).expect(201);
    await a.a.put(`/conversations/${id}/timer`, { seconds: 3600 }).expect(400);
    await a.a.put(`/conversations/${id}/timer`, { seconds: 86_400 }).expect(204);
    const after = (await b.a.post(`/conversations/${id}/messages`, { text: 'after' }).expect(201)).body;
    expect(after.expiresAt).not.toBeNull();
    const list = (await a.a.get('/conversations').expect(200)).body;
    expect(list[0].disappearSeconds).toBe(86_400);

    const later = new Date(Date.now() + 2 * 86_400_000);
    const result = await ctx.app.get(MaintenanceService).run(later);
    expect(result.messagesDisappeared).toBeGreaterThanOrEqual(1);
    const left = (await messages(a, id)).map((m: { text: string; kind: string }) => m.text);
    expect(left).toContain('before');
    expect(left).not.toContain('after');
  });

  it('archive, favourite and delete chat are yours alone', async () => {
    const { a, b, c, id } = await chat();
    await b.a.post(`/conversations/${id}/messages`, { text: 'hello' }).expect(201);
    await a.a.patch(`/conversations/${id}/prefs`, { archived: true, favourite: true }).expect(204);
    await c.a.patch(`/conversations/${id}/prefs`, { archived: true }).expect(404);
    expect((await a.a.get('/conversations').expect(200)).body[0]).toMatchObject({ archived: true, favourite: true });
    expect((await b.a.get('/conversations').expect(200)).body[0]).toMatchObject({ archived: false, favourite: false });

    await a.a.post('/conversations/clear', { ids: [id] }).expect(204);
    await c.a.post('/conversations/clear', { ids: [id] }).expect(404);
    expect((await a.a.get('/conversations').expect(200)).body).toEqual([]);
    expect((await b.a.get('/conversations').expect(200)).body).toHaveLength(1);

    // A new message brings it back, without the old ones.
    await b.a.post(`/conversations/${id}/messages`, { text: 'still there?' }).expect(201);
    const back = (await a.a.get('/conversations').expect(200)).body;
    expect(back[0]).toMatchObject({ id, unread: 1, archived: false });
    expect((await messages(a, id)).map((m: { text: string }) => m.text)).toEqual(['still there?']);
  });

  it('a report keeps its own copy of a snap, which only a reviewer with an open case can see', async () => {
    const { a, b, id } = await chat();
    const snap = (await upload(a, id, 'PHOTO', fakeJpeg(), 'image/jpeg').expect(201)).body;
    await b.a.get(`/conversations/${id}/messages/${snap.id}/media`).expect(200);
    await b.a.post(`/conversations/${id}/messages/${snap.id}/closed`).expect(204);
    // Just closed: it's kept for the replay window (ADR 0057), so a report made straight after
    // seeing it keeps its own copy for the reviewer.
    await b.a.post('/reports', { conversationId: id, category: 'HARASSMENT', messageId: snap.id }).expect(201);
    const report = await ctx.prisma.report.findFirstOrThrow({ where: { reporterId: b.id } });
    expect(await ctx.prisma.reportMedia.count({ where: { reportId: report.id } })).toBe(1);

    // The first snap's replay window passes and the sweep deletes it (ADR 0057).
    await ctx.prisma.messageOpen.updateMany({ where: { messageId: snap.id }, data: { closedAt: new Date(Date.now() - 6 * 60_000) } });
    await ctx.app.get(ChatActionsService).sweep();
    expect((await ctx.prisma.messageMedia.findUniqueOrThrow({ where: { messageId: snap.id } })).data).toBeNull();

    // Reported before opening: the report's copy outlives the snap.
    const snap2 = (await upload(a, id, 'PHOTO', fakeJpeg(), 'image/jpeg').expect(201)).body;
    await ctx.prisma.report.deleteMany({});
    await b.a.post('/reports', { conversationId: id, category: 'HARASSMENT', messageId: snap2.id }).expect(201);
    const r2 = await ctx.prisma.report.findFirstOrThrow({ where: { reporterId: b.id } });
    const [media] = await ctx.prisma.reportMedia.findMany({ where: { reportId: r2.id } });
    expect(media).toMatchObject({ sender: 'REPORTED', kind: 'PHOTO' });
    await a.a.post(`/conversations/${id}/messages/delete`, { ids: [snap2.id], forEveryone: true }).expect(204);
    expect(await ctx.prisma.reportMedia.count({ where: { reportId: r2.id } })).toBe(1);

    const rcookie = await signInNamed(ctx, R.phone, R.e164, R.name);
    const rid = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: R.name } })).id;
    await ctx.prisma.userRole.create({ data: { userId: rid, role: 'SAFETY_REVIEWER' } });
    const rev = api(ctx, rcookie);
    await rev.get(`/admin/reports/${r2.id}/media/${media!.id}`).expect(409);
    const view = (await rev.post(`/admin/reports/${r2.id}/open`, { purpose: 'INVESTIGATE_REPORT' }).expect(200)).body;
    expect(view.evidenceMedia).toEqual([expect.objectContaining({ id: media!.id, from: 'REPORTED', kind: 'PHOTO' })]);
    const res = await rev.get(`/admin/reports/${r2.id}/media/${media!.id}`).expect(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'safety.evidence_media_viewed', actorUserId: rid } })).toBe(1);
    // Members can't reach the admin route.
    await b.a.get(`/admin/reports/${r2.id}/media/${media!.id}`).expect(403);
  });
});
