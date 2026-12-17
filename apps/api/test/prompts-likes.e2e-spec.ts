import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, givePlus, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const W = p(1, 'Ifeoma');
const M = p(2, 'Segun');

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Prompts, likes with a comment, and a verified ID before chatting (ADR 0046). */
describe('Prompts, likes and verified chats', () => {
  let ctx: TestContext;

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

  async function single(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;
    const w = { cookie, a: api(ctx, cookie), id };
    await onboard(ctx, cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' }).expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await w.a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return w;
  }

  const verify = async (who: Who) => {
    await who.a.post('/verification/start', { consent: true }).expect(200);
    await who.a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
  };

  it('saves up to three prompt answers and shows them on the card', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');

    await w.a.put('/participants/me/prompts', { prompts: [{ prompt: 'NOT_A_PROMPT', answer: 'x y' }] }).expect(400);
    await w.a
      .put('/participants/me/prompts', {
        prompts: [1, 2, 3, 4].map(() => ({ prompt: 'IDEAL_SUNDAY', answer: 'Church, then suya' })),
      })
      .expect(400);
    const saved = (
      await w.a
        .put('/participants/me/prompts', {
          prompts: [
            { prompt: 'IDEAL_SUNDAY', answer: '  Church,   then suya with friends ' },
            { prompt: 'GREEN_FLAG', answer: 'Kind to waiters' },
          ],
        })
        .expect(200)
    ).body;
    expect(saved).toEqual([
      { prompt: 'IDEAL_SUNDAY', answer: 'Church, then suya with friends' },
      { prompt: 'GREEN_FLAG', answer: 'Kind to waiters' },
    ]);

    const card = (await m.a.get('/discover').expect(200)).body.cards.find((c: { userId: string }) => c.userId === w.id);
    expect(card.prompts).toEqual(saved);
    expect(card.verified).toBe(false);
    await verify(w);
    const again = (await m.a.get('/discover').expect(200)).body.cards.find((c: { userId: string }) => c.userId === w.id);
    expect(again.verified).toBe(true);
  });

  it('a like on a prompt carries the comment to that person only, and checks the target is theirs', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    await w.a.put('/participants/me/prompts', { prompts: [{ prompt: 'IDEAL_SUNDAY', answer: 'Church, then suya' }] }).expect(200);

    // Not on her profile; a comment without a target; a bad format.
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED', liked: 'prompt:GREEN_FLAG' }).expect(400);
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED', liked: 'photo:5' }).expect(400);
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED', comment: 'Hi' }).expect(400);
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED', liked: 'bio' }).expect(400);
    // The Likes list is Plus (ADR 0065).
    await givePlus(ctx, w.id);
    await givePlus(ctx, m.id);
    expect((await w.a.get('/interests').expect(200)).body).toEqual([]);

    await m.a
      .post(`/discover/${w.id}`, { action: 'INTERESTED', liked: 'prompt:IDEAL_SUNDAY', comment: 'Which suya spot though?' })
      .expect(200);
    const [i] = (await w.a.get('/interests').expect(200)).body;
    expect(i.liked).toEqual({ target: { kind: 'PROMPT', prompt: 'IDEAL_SUNDAY' }, answer: 'Church, then suya' });
    expect(i.comment).toBe('Which suya spot though?');
    // Stored encrypted.
    const row = await ctx.prisma.interest.findFirstOrThrow({ where: { fromId: m.id } });
    expect(row.commentEncrypted).not.toContain('suya');
    // He doesn't see it echoed anywhere he can read.
    expect(JSON.stringify((await m.a.get('/interests').expect(200)).body)).not.toContain('suya spot');
  });

  it('a like on a photo works, and a plain Interested still does', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED', liked: 'photo:0', comment: 'Great smile' }).expect(200);
    await givePlus(ctx, w.id); // the Likes list is Plus (ADR 0065)
    const [i] = (await w.a.get('/interests').expect(200)).body;
    expect(i.liked).toEqual({ target: { kind: 'PHOTO', position: 0 }, answer: null });

    await resetDb(ctx);
    const w2 = await single(W, 'WOMAN');
    const m2 = await single(M, 'MAN');
    await m2.a.post(`/discover/${w2.id}`, { action: 'INTERESTED' }).expect(200);
    await givePlus(ctx, w2.id);
    const [j] = (await w2.a.get('/interests').expect(200)).body;
    expect(j.liked).toBeNull();
    expect(j.comment).toBeNull();
  }, 180_000);

  it('a match chat needs a verified ID before sending; reading still works', async () => {
    const w = await single(W, 'WOMAN');
    const m = await single(M, 'MAN');
    await m.a.post(`/discover/${w.id}`, { action: 'INTERESTED' }).expect(200);
    const res = (await w.a.post(`/discover/${m.id}`, { action: 'INTERESTED' }).expect(200)).body;
    const id = res.conversationId as string;
    await w.a.post(`/conversations/${id}/agree`).expect(200);

    const view = (await w.a.get(`/conversations/${id}/messages`).expect(200)).body;
    expect(view).toMatchObject({ needsVerification: true, canSend: false });
    const refused = (await w.a.post(`/conversations/${id}/messages`, { text: 'Hello' }).expect(403)).body;
    expect(refused.code).toBe('VERIFICATION_REQUIRED');

    await verify(w);
    expect((await w.a.get(`/conversations/${id}/messages`).expect(200)).body).toMatchObject({ needsVerification: false, canSend: true });
    await w.a.post(`/conversations/${id}/messages`, { text: 'Hello' }).expect(201);
  }, 180_000);
});
