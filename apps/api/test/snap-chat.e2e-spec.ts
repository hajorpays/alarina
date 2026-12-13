import { PhotoScreenService } from '../src/safety/photo-screen.service';
import { SafetyReviewService } from '../src/safety/safety-review.service';
import { fakeJpeg, mp4 } from './jpeg-fixtures';
import { api, createTestApp, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 01${String(n).padStart(2, '0')}`,
  e164: `+23480392001${String(n).padStart(2, '0')}`,
  name,
});
const A = p(1, 'Ifeoma');
const B = p(2, 'Tunde');
const C = p(3, 'Kemi'); // outside the chat

type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
  cookie: string;
}

/** Snap-style chat (ADR 0057): after viewing, save in chat, edit, replay, mute, streaks, stickers. */
describe('Snap-style chat', () => {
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

  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- tests read the API's JSON loosely
  const messages = async (who: Who, id: string) => (await who.a.get(`/conversations/${id}/messages`).expect(200)).body.messages;

  it('new chats start on "after viewing": seen messages go once both have left, saved ones stay', async () => {
    const { a, b, id } = await chat();
    expect((await a.a.get('/conversations').expect(200)).body[0].disappearSeconds).toBe(-1);
    const keep = (await a.a.post(`/conversations/${id}/messages`, { text: 'Keep this one' }).expect(201)).body;
    await a.a.post(`/conversations/${id}/messages`, { text: 'See you Saturday' }).expect(201);
    await b.a.put(`/conversations/${id}/messages/${keep.id}/saved`, { saved: true }).expect(204);

    // Tunde reads, both leave: the unsaved one goes, the saved one stays (for both).
    expect(await messages(b, id)).toHaveLength(2);
    await b.a.post(`/conversations/${id}/away`).expect(204);
    expect(await messages(a, id)).toHaveLength(2); // Ifeoma hasn't left since
    await a.a.post(`/conversations/${id}/away`).expect(204);
    const left = await messages(a, id);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ text: 'Keep this one', saved: true });

    // Unsaving lets it go the next time everyone has left.
    await a.a.put(`/conversations/${id}/messages/${keep.id}/saved`, { saved: false }).expect(204);
    await b.a.post(`/conversations/${id}/away`).expect(204);
    await a.a.post(`/conversations/${id}/away`).expect(204);
    expect(await messages(a, id)).toHaveLength(0);

    // Something Tunde hasn't read yet stays.
    await a.a.post(`/conversations/${id}/messages`, { text: 'Unread' }).expect(201);
    await a.a.post(`/conversations/${id}/away`).expect(204);
    expect(await ctx.prisma.message.count({ where: { conversationId: id, expiresAt: null } })).toBe(1);
  });

  it('edits your own text for a few minutes, marked Edited; never someone else’s', async () => {
    const { a, b, c, id } = await chat();
    const m = (await a.a.post(`/conversations/${id}/messages`, { text: 'Lunch at 1?' }).expect(201)).body;
    expect(m).toMatchObject({ canEdit: true, edited: false });
    const edited = (await a.a.patch(`/conversations/${id}/messages/${m.id}`, { text: 'Lunch at 2?' }).expect(200)).body;
    expect(edited).toMatchObject({ text: 'Lunch at 2?', edited: true });
    expect((await messages(b, id))[0]).toMatchObject({ text: 'Lunch at 2?', edited: true, canEdit: false });
    await b.a.patch(`/conversations/${id}/messages/${m.id}`, { text: 'Not mine' }).expect(404);
    await c.a.patch(`/conversations/${id}/messages/${m.id}`, { text: 'Outsider' }).expect(404);
    // After the window, no more edits.
    await ctx.prisma.message.update({ where: { id: m.id }, data: { createdAt: new Date(Date.now() - 6 * 60_000) } });
    expect((await a.a.patch(`/conversations/${id}/messages/${m.id}`, { text: 'Too late' }).expect(409)).body.code).toBe('EDIT_WINDOW_PASSED');
  });

  it('muting stops the notification, not the message', async () => {
    const { a, b, id } = await chat();
    await b.a.patch(`/conversations/${id}/prefs`, { mute: 'WEEK' }).expect(204);
    expect((await b.a.get('/conversations').expect(200)).body[0].mutedUntil).toEqual(expect.any(String));
    await a.a.post(`/conversations/${id}/messages`, { text: 'Hello' }).expect(201);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, kind: 'NEW_MESSAGE' } })).toBe(0);
    expect(await messages(b, id)).toHaveLength(1);
    await b.a.patch(`/conversations/${id}/prefs`, { mute: 'OFF' }).expect(204);
    await a.a.post(`/conversations/${id}/messages`, { text: 'Hello again' }).expect(201);
    expect(await ctx.prisma.notification.count({ where: { userId: b.id, kind: 'NEW_MESSAGE' } })).toBe(1);
    await b.a.patch(`/conversations/${id}/prefs`, { mute: 'FOREVER' }).expect(400);
  });

  it('counts a streak only on days you both write, and shows it from 3 days', async () => {
    const { a, b, id } = await chat();
    const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
    // Two days in a row already done, the last one yesterday (Lagos time).
    const yesterday = new Date(Date.now() + 3_600_000 - 86_400_000).toISOString().slice(0, 10);
    await ctx.prisma.conversation.update({ where: { id }, data: { streakCount: 2, streakDay: new Date(`${yesterday}T00:00:00Z`) } });
    await a.a.post(`/conversations/${id}/messages`, { text: 'Morning!' }).expect(201);
    let list = (await a.a.get('/conversations').expect(200)).body[0];
    expect(list).toMatchObject({ streak: 0, streakEnding: false }); // 2 doesn't show yet
    await b.a.post(`/conversations/${id}/messages`, { text: 'Morning to you' }).expect(201);
    list = (await a.a.get('/conversations').expect(200)).body[0];
    expect(list).toMatchObject({ streak: 3, streakEnding: false });
    // A gap starts it again.
    await ctx.prisma.conversation.update({ where: { id }, data: { streakDay: new Date(`${day(0)}T00:00:00Z`) } });
    expect((await a.a.get('/conversations').expect(200)).body[0].streak).toBe(0);
  });

  it('sends our own stickers; nothing else', async () => {
    const { a, c, id } = await chat();
    const s = (await a.a.post(`/conversations/${id}/stickers`, { sticker: 'heart' }).expect(201)).body;
    expect(s).toMatchObject({ kind: 'STICKER', text: 'heart' });
    await a.a.post(`/conversations/${id}/stickers`, { sticker: 'anything' }).expect(400);
    await c.a.post(`/conversations/${id}/stickers`, { sticker: 'heart' }).expect(404);

    // GIFs were removed for now: there's no route for them.
    expect((await a.a.get('/conversations/gifs')).status).not.toBe(200);
    await a.a.post(`/conversations/${id}/gifs`, { gifId: 'wave' }).expect(404);
  });

  it('our own photo check: flagged chat photos arrive blurred, repeats raise a flag, profile photos are refused', async () => {
    const { a, b, id } = await chat();
    const screen = ctx.app.get(PhotoScreenService);
    screen.classifier = () => Promise.resolve({ Porn: 0.9, Neutral: 0.1 });
    try {
      const send = () => ctx.http().post(`/api/v1/conversations/${id}/media?kind=PHOTO&viewOnce=false`).set(H).set('Cookie', a.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg());
      const first = (await send().expect(201)).body;
      // Blurred for the person receiving it; the sender sees their own photo as normal.
      expect(first.media.sensitive).toBe(false);
      expect((await messages(b, id)).find((m: { id: string }) => m.id === first.id).media.sensitive).toBe(true);
      expect(await ctx.prisma.safetyFlag.count()).toBe(0);
      await send().expect(201);
      await send().expect(201);
      // Three in a month: one flag for the safety team, by reference, counts only.
      const flags = await ctx.app.get(SafetyReviewService).flags(b.id);
      expect(flags).toEqual([expect.objectContaining({ kind: 'SENSITIVE_PHOTOS', count: 3 })]);
      expect(JSON.stringify(flags)).not.toContain(a.id);

      // Videos: frames go through the same check.
      screen.frameGrabber = () => Promise.resolve([fakeJpeg(224, 224), fakeJpeg(224, 224)]);
      const video = (await ctx.http().post(`/api/v1/conversations/${id}/media?kind=VIDEO&viewOnce=false`).set(H).set('Cookie', a.cookie).set('Content-Type', 'video/mp4').send(mp4(5, 'vide')).expect(201)).body;
      expect((await messages(b, id)).find((m: { id: string }) => m.id === video.id).media.sensitive).toBe(true);

      // A profile photo it flags is refused.
      await onboard(ctx, b.cookie);
      const res = await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', b.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(422);
      expect(res.body.message).toMatch(/can’t be used on your profile/);
    } finally {
      screen.classifier = null;
      screen.frameGrabber = null;
    }
  });
});
