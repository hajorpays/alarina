import { CompanionService } from '../src/circles/companion.service';
import { CryptoService } from '../src/crypto/crypto.service';
import { fakeJpeg } from './jpeg-fixtures';
import { api, createTestApp, givePlus, H, onboard, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 900 00${String(n).padStart(2, '0')}`,
  e164: `+23480390000${String(n).padStart(2, '0')}`,
  name,
});
const R = p(1, 'Ronke'); // recommender
const W = p(2, 'Wunmi'); // woman looking (gets a pass)
const M1 = p(3, 'Musa'); // man in the circle
const M2 = p(4, 'Kunle'); // man in the circle, not shown
const W2 = p(5, 'Zara'); // another woman in the circle
const O = p(6, 'Obi'); // outsider
const R2 = p(7, 'Tobi'); // a second recommender

const T = p(8, 'Tolu'); // a friend brought in by a member
const R3 = p(9, 'Bayo'); // someone without a profile

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** Circles, passes, "Interested" and Spotlights (ADR 0031). */
describe('Circles', () => {
  // Each test builds a circle of seven signed-in, onboarded people first; 30s is too tight on a busy machine.
  jest.setTimeout(120_000);
  let ctx: TestContext;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    ctx = await createTestApp();
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    filler = 0;
  });

  // Friends a coordinator picks to start a circle (ADR 0036); they're invited, not members.
  const FILLERS = ['Amaka', 'Bolu', 'Chika', 'Dele', 'Efe', 'Funmi', 'Gbenga', 'Hauwa'];
  let filler = 0;
  async function starters(owner: Who) {
    const out: { userId: string; vouch: 'KNOWN_PERSONALLY' }[] = [];
    for (let i = 0; i < 2; i++) {
      const n = filler++;
      const f = await person(p(40 + n, FILLERS[n]!));
      await befriend(owner, f);
      out.push({ userId: f.id, vouch: 'KNOWN_PERSONALLY' });
    }
    return out;
  }

  const idOf = async (who: Person) =>
    (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;

  async function person(who: Person): Promise<Who> {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    return { cookie, a: api(ctx, cookie), id: await idOf(who) };
  }

  const upload = (who: Who, position = 0) =>
    ctx
      .http()
      .put(`/api/v1/participants/me/photos/${position}`)
      .set(H)
      .set('Cookie', who.cookie)
      .set('Content-Type', 'image/jpeg')
      .send(fakeJpeg(1080, 1350));

  /** Complete, active profile with a photo â€” and NO identity verification (ADR 0031). */
  async function participant(who: Person, gender: 'WOMAN' | 'MAN'): Promise<Who> {
    const w = await person(who);
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a
      .patch('/participants/me/basics', { gender, seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN' })
      .expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await upload(w).expect(200);
    return w;
  }

  /** Friends by code (ADR 0032): `b` enters `a`'s code and `a` accepts. */
  async function befriend(a: Who, b: Who) {
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    expect((await b.a.post('/friends/requests', { code }).expect(200)).body.status).toBe('SENT');
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }

  /** The coordinator adds a friend; the friend says yes (ADR 0032). */
  async function join(circleId: string, who: Who, owner: Who, show = true, spotlight = false) {
    await befriend(owner, who);
    await owner.a.post('/circles/mine/members', { userId: who.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await who.a.post(`/circles/${circleId}/invite/accept`, { showInCircle: show }).expect(200);
    if (spotlight) {
      await who.a.patch(`/circles/${circleId}/membership`, { spotlightOptIn: true }).expect(200);
    }
    const mine = (await owner.a.get('/circles/mine').expect(200)).body.circle;
    return mine.members.find((m: { userId: string }) => m.userId === who.id).memberId as string;
  }

  /** `browse`: members browse without a pass (the ADR 0032 default). Off keeps passes the only way. */
  async function setup(browse = false) {
    const r = await person(R);
    const picked = await starters(r);
    const circle = (await r.a.put('/circles/mine', { listed: true, state: 'LAGOS', membersBrowse: browse, members: picked }).expect(200)).body;
    const w = await participant(W, 'WOMAN');
    const m1 = await participant(M1, 'MAN');
    const m2 = await participant(M2, 'MAN');
    const w2 = await participant(W2, 'WOMAN');
    const ids = {
      w: await join(circle.circle.id, w, r, false),
      m1: await join(circle.circle.id, m1, r),
      m2: await join(circle.circle.id, m2, r, false),
      w2: await join(circle.circle.id, w2, r),
    };
    return { r, circleId: circle.circle.id as string, w, m1, m2, w2, ids, starters: picked.map((x) => x.userId) };
  }

  it('lets a recommender start a circle and lists it without naming members', async () => {
    const s = await setup();
    const o = await person(O);
    const dir = (await o.a.get('/circles/directory').expect(200)).body;
    expect(dir).toHaveLength(1);
    expect(dir[0]).toMatchObject({ ownerName: 'Ronke', membersBand: 'Under 10', yours: null });
    expect(JSON.stringify(dir)).not.toMatch(/Musa|Wunmi|Kunle|Zara/);
    // The recommender sees their members and gains the matchmaker role.
    const mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.members).toHaveLength(4);
    expect(await ctx.prisma.userRole.count({ where: { userId: s.r.id, role: 'MATCHMAKER' } })).toBe(1);
  });

  it('lists your people: your recommender and friends in your circle, never fellow members', async () => {
    const s = await setup();
    const seen = (await s.w.a.get('/circles/friends').expect(200)).body;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ userId: s.r.id, name: 'Ronke', how: ['YOUR_RECOMMENDER'], photo: true });
    expect(seen[0].circle).toMatchObject({ id: s.circleId, yours: 'MEMBER', pass: null, left: null });
    // A fellow member is not one of your people, and can't be looked up.
    await s.w.a.get(`/circles/friends/${s.m1.id}`).expect(404);
    // With a pass: how many of their friends you haven't answered yet.
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    const one = (await s.w.a.get(`/circles/friends/${s.r.id}`).expect(200)).body;
    expect(one.circle.pass).not.toBeNull();
    expect(one.circle.left).toBe(1);
    // The recommender sees everyone in their circle, with photos where shared.
    const theirs = (await s.r.a.get('/circles/friends').expect(200)).body;
    expect(theirs.map((f: { userId: string }) => f.userId).sort()).toEqual([s.w.id, s.m1.id, s.m2.id, s.w2.id, ...s.starters].sort());
    expect(theirs.find((f: { userId: string }) => f.userId === s.m1.id)).toMatchObject({ how: ['IN_YOUR_CIRCLE'], photo: true, circle: null });
  });

  it('suggests the one best fit in a circle you can browse, with plain reasons and no score', async () => {
    const s = await setup();
    await s.r.a.post("/circles/mine/passes", { memberId: s.ids.w }).expect(200);
    const best = (await s.w.a.get(`/discover/best?circle=${s.circleId}`).expect(200)).body;
    // Only someone she could already see: Musa (Kunle isn't shown, Zara is a woman).
    expect(best.card.userId).toBe(s.m1.id);
    expect(Array.isArray(best.reasons)).toBe(true);
    expect(JSON.stringify(best)).not.toMatch(/score/i);
    // Someone who can't browse the circle gets nothing.
    const outsider = await participant(O, 'MAN');
    expect((await outsider.a.get(`/discover/best?circle=${s.circleId}`).expect(200)).body).toEqual({});
    // Once she has answered him, there's nobody left to suggest.
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'NOT_NOW' }).expect(200);
    expect((await s.w.a.get(`/discover/best?circle=${s.circleId}`).expect(200)).body).toEqual({});
  });

  it('asks another circle straight from a list of friends’ circles, with no link', async () => {
    const s = await setup();
    // Tobi runs an open circle of his own.
    const r2 = await person(R2);
    const c2 = (await r2.a.put('/circles/mine', { listed: true, state: 'LAGOS', members: await starters(r2) }).expect(200)).body.circle.id as string;
    await join(c2, await participant(p(60, 'Ife'), 'WOMAN'), r2);
    await join(c2, await participant(p(61, 'Dayo'), 'MAN'), r2);
    // Not friends yet: Ronke can't see or ask his circle.
    expect((await s.r.a.get('/network-referrals/circles').expect(200)).body).toEqual([]);
    await s.r.a.post('/network-referrals', { memberId: s.ids.w, circleId: c2 }).expect(404);
    // Friends: it's listed, and the referral goes straight to Tobi.
    await befriend(s.r, r2);
    const list = (await s.r.a.get('/network-referrals/circles').expect(200)).body;
    expect(list.map((c: { circleId: string; how: string }) => [c.circleId, c.how])).toEqual([[c2, 'FRIEND']]);
    const created = (await s.r.a.post('/network-referrals', { memberId: s.ids.w, circleId: c2, note: 'Warm and funny' }).expect(201)).body;
    expect(created.link).toBeNull();
    const waiting = (await r2.a.get('/network-referrals').expect(200)).body.received;
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ status: 'EXPLORING', fromName: 'Ronke', note: 'Warm and funny' });
    expect(JSON.stringify(waiting)).not.toContain('Wunmi');
    // Asking the same circle about the same friend twice is refused.
    await s.r.a.post('/network-referrals', { memberId: s.ids.w, circleId: c2 }).expect(409);
  });

  it('asks a circle for one specific thing about up to three people: a match, a pass or an invitation (ADR 0044)', async () => {
    const s = await setup();
    const r2 = await person(R2);
    const c2 = (await r2.a.put('/circles/mine', { listed: true, state: 'LAGOS', members: await starters(r2) }).expect(200)).body.circle.id as string;
    await join(c2, await participant(p(60, 'Ife'), 'WOMAN'), r2);
    await join(c2, await participant(p(61, 'Dayo'), 'MAN'), r2);
    await befriend(s.r, r2);
    const w = `circle:${s.ids.w}`;
    const m1 = `circle:${s.ids.m1}`;
    // Never open-ended, and never more than three people at once.
    await s.r.a.post('/network-referrals/ask', { circleId: c2, people: [w], ask: 'ANYTHING' }).expect(400);
    await s.r.a.post('/network-referrals/ask', { circleId: c2, people: [w, m1, `circle:${s.ids.m2}`, `circle:${s.ids.w2}`], ask: 'MATCH' }).expect(400);

    expect((await s.r.a.post('/network-referrals/ask', { circleId: c2, people: [w], ask: 'PASS' }).expect(201)).body).toEqual({ sent: 1, skipped: 0 });
    // Wunmi already has an open ask there: skipped, Musa goes.
    expect((await s.r.a.post('/network-referrals/ask', { circleId: c2, people: [w, m1], ask: 'JOIN', note: 'Kind and funny' }).expect(201)).body).toEqual({ sent: 1, skipped: 1 });
    await s.r.a.post('/network-referrals/ask', { circleId: c2, people: [w, m1], ask: 'MATCH' }).expect(409);

    const received = (await r2.a.get('/network-referrals').expect(200)).body.received as { id: string; ask: string; circleName: string | null }[];
    const pass = received.find((x) => x.ask === 'PASS')!;
    const invite = received.find((x) => x.ask === 'JOIN')!;
    expect(pass.circleName).toEqual(expect.any(String));
    expect(JSON.stringify(received)).not.toMatch(/Wunmi|Musa/);
    // A pass ask isn't answered with a match, or passed on.
    const theirs = (await r2.a.get('/introduction-proposals/people').expect(200)).body;
    await r2.a.post(`/network-referrals/${pass.id}/suggest`, { ref: theirs[0].ref }).expect(409);
    await r2.a.post(`/network-referrals/${pass.id}/forward`, { circleId: c2 }).expect(422);

    await r2.a.post(`/network-referrals/${pass.id}/grant`).expect(200);
    expect(await ctx.prisma.circlePass.count({ where: { circleId: c2, seekerId: s.w.id, visitor: true, revokedAt: null } })).toBe(1);
    await r2.a.post(`/network-referrals/${invite.id}/grant`).expect(200);
    expect(await ctx.prisma.circleMember.findFirstOrThrow({ where: { circleId: c2, userId: s.m1.id } })).toMatchObject({ status: 'INVITED', vouch: 'THROUGH_FRIEND' });
    // Answered once only; and Ronke sees that each was answered, nothing more.
    await r2.a.post(`/network-referrals/${pass.id}/grant`).expect(409);
    const sent = (await s.r.a.get('/network-referrals').expect(200)).body.sent as { ask: string; status: string }[];
    expect(sent.map((x) => `${x.ask}:${x.status}`).sort()).toEqual(['JOIN:SUGGESTED', 'PASS:SUGGESTED']);

    // The coordinator's companion checks in about someone new in their circle, by first name.
    // Twice a week the companion's "how are you finding things?" comes first (ADR 0053), so look
    // on a day that isn't one of those (two of them are never three days in a row).
    const companion = ctx.app.get(CompanionService);
    const days = [0, 1, -1].map((d) => new Date(Date.now() + d * 86_400_000));
    const checks = await Promise.all(days.map((d) => companion.checkIn(s.r.id, d)));
    expect(checks.find((x) => x.checkIn?.kind !== 'CARE')?.checkIn).toMatchObject({ kind: 'NEW_IN_YOUR_CIRCLE', action: { href: '/introduce' } });
  }, 180_000);

  it('introduces Spotlight and passes once the circle opens, until the coordinator tries each', async () => {
    const s = await setup();
    const companion = ctx.app.get(CompanionService);
    // Look past the twice-weekly "how are you?" check-in (ADR 0053), as above.
    const days = [0, 1, -1].map((d) => new Date(Date.now() + d * 86_400_000));
    const tip = async () => (await Promise.all(days.map((d) => companion.checkIn(s.r.id, d)))).find((x) => x.checkIn && x.checkIn.kind !== 'CARE')?.checkIn ?? null;
    // Nobody is new any more, so "someone just joined" doesn't come first.
    await ctx.prisma.circleMember.updateMany({ where: { circleId: s.circleId }, data: { joinedAt: new Date(Date.now() - 30 * 86_400_000) } });

    // Nobody has agreed to a Spotlight yet: the pass comes first.
    expect(await tip()).toMatchObject({ kind: 'PASS_TIP', action: { href: `/circle/offer-pass?circle=${s.circleId}` } });
    // A member agrees: now Spotlight is suggested, by circle, never naming anyone.
    await s.m1.a.patch(`/circles/${s.circleId}/membership`, { spotlightOptIn: true }).expect(200);
    const spot = await tip();
    expect(spot).toMatchObject({ kind: 'SPOTLIGHT_TIP', action: { href: `/circle/pick?action=spotlight&circle=${s.circleId}` } });
    expect(JSON.stringify(spot)).not.toMatch(/Musa|Wunmi|Kunle|Zara/);
    // Once tried, it stops, and the pass suggestion follows.
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.m1 }).expect(200);
    expect((await tip())?.kind).toBe('PASS_TIP');
  }, 180_000);

  it('lets a member ask for a pass; "Not now" is never shown to them', async () => {
    const s = await setup();
    // Only members can ask.
    const outsider = await participant(O, 'MAN');
    await outsider.a.post(`/circles/${s.circleId}/pass-ask`).expect(404);

    const asked = (await s.w.a.post(`/circles/${s.circleId}/pass-ask`).expect(200)).body.passAskedAt;
    // Asking again is quiet: same ask, no second notification.
    expect((await s.w.a.post(`/circles/${s.circleId}/pass-ask`).expect(200)).body.passAskedAt).toBe(asked);
    let mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.members.find((m: { userId: string }) => m.userId === s.w.id).passAsked).toBe(true);

    // "Not now": gone for the recommender, unchanged for the member.
    await s.r.a.post(`/circles/mine/pass-asks/${s.ids.w}/dismiss`).expect(200);
    await s.r.a.post(`/circles/mine/pass-asks/${s.ids.w}/dismiss`).expect(404);
    mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.members.find((m: { userId: string }) => m.userId === s.w.id).passAsked).toBe(false);
    expect((await s.w.a.get(`/circles/friends/${s.r.id}`).expect(200)).body.circle.passAskedAt).toBe(asked);
    const membership = (await s.w.a.get('/circles/memberships').expect(200)).body.find((m: { circleId: string }) => m.circleId === s.circleId);
    expect(membership.passAskedAt).toBe(asked);

    // Another recommender can't dismiss it; giving the pass closes the ask.
    await s.w.a.post(`/circles/${s.circleId}/pass-ask`).expect(200);
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    expect((await s.w.a.get(`/circles/friends/${s.r.id}`).expect(200)).body.circle.passAskedAt).toBeNull();
    await s.w.a.post(`/circles/${s.circleId}/pass-ask`).expect(409);
  });

  it('shows a pass holder only members who chose to be shown and fit both ways', async () => {
    const s = await setup();
    // No pass yet: nothing.
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    const d = (await s.w.a.get('/discover').expect(200)).body;
    // Musa is shown; Kunle chose not to be; Zara is a woman (pairings); Ronke is the owner.
    expect(d.cards.map((c: { firstName: string }) => c.firstName)).toEqual(['Musa']);
    expect(d.cards[0]).toMatchObject({ vouch: 'Known personally by Ronke', photoCount: 1 });
    expect(d.passes[0]).toMatchObject({ ownerName: 'Ronke', left: 1 });
    expect(d.circleId).toBeNull();
    // Limited to that circle; a circle you hold no pass for gives nothing.
    const one = (await s.w.a.get(`/discover?circle=${d.passes[0].circleId}`).expect(200)).body;
    expect(one.circleId).toBe(d.passes[0].circleId);
    expect(one.cards).toHaveLength(1);
    const other = (await s.w.a.get('/discover?circle=00000000-0000-4000-8000-000000000000').expect(200)).body;
    expect(other.circleId).toBeNull();
    await s.w.a.get('/discover?circle=not-a-uuid').expect(400);
  });

  it('serves photos only to people allowed to see them', async () => {
    const s = await setup();
    const o = await person(O);
    const photo = (who: Who, subject: string) =>
      ctx.http().get(`/api/v1/people/${subject}/photos/0`).set(H).set('Cookie', who.cookie);
    const faces = async () => (await s.w.a.get('/circles/memberships').expect(200)).body[0].preview as string[];
    await photo(s.w, s.m1.id).expect(404); // no pass yet
    expect(await faces()).toEqual([]);
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    // The circle card's faces are only people whose photos the pass already opens.
    const shown = await faces();
    expect(shown).toContain(s.m1.id);
    expect(shown).not.toContain(s.m2.id);
    expect(shown).not.toContain(s.w.id);
    for (const id of shown) await photo(s.w, id).expect(200);
    await photo(s.w, s.m1.id).expect(200);
    await photo(s.w, s.m2.id).expect(404); // Kunle is not shown
    await photo(o, s.m1.id).expect(404); // outsider
    await photo(s.r, s.m1.id).expect(200); // the recommender sees members who share photos
    await photo(s.r, s.m2.id).expect(200); // and Kunle, whose application shared his card with her
    // Revoking the pass takes effect at once.
    const passId = (await s.r.a.get('/circles/mine').expect(200)).body.circle.members.find(
      (m: { userId: string }) => m.userId === s.w.id,
    ).pass.id;
    await s.r.a.del(`/circles/mine/passes/${passId}`).expect(200);
    await photo(s.w, s.m1.id).expect(404);
    expect(await faces()).toEqual([]);
  });

  it('matches only when both say yes, and never reveals a "Not now"', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    const res = (
      await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200)
    ).body;
    expect(res.matched).toBe(false);
    // The card does not come back.
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    // Musa sees Wunmi waiting (the list is Plus, ADR 0065), with her photo now visible to him.
    await givePlus(ctx, s.m1.id);
    const incoming = (await s.m1.a.get('/interests').expect(200)).body;
    expect(incoming).toHaveLength(1);
    expect(incoming[0].person.firstName).toBe('Wunmi');
    await ctx.http().get(`/api/v1/people/${s.w.id}/photos/0`).set(H).set('Cookie', s.m1.cookie).expect(200);

    const yes = (await s.m1.a.post(`/interests/${incoming[0].id}/respond`, { accept: true }).expect(200)).body;
    expect(yes.matched).toBe(true);
    expect(yes.conversationId).toBeTruthy();
    // Both see the introduction, credited to the circle.
    const intros = (await s.w.a.get('/introductions').expect(200)).body;
    expect(intros[0]).toMatchObject({ stage: 'INTRODUCED', source: "Met in Ronke's circle" });
    // And can message each other.
    await s.w.a.post(`/conversations/${yes.conversationId}/agree`).expect(200);
    await s.w.a.post(`/conversations/${yes.conversationId}/messages`, { text: 'Hello Musa' }).expect(201);
    // A few days on, the companion asks how it went: a rating only, never naming him (ADR 0044).
    expect((await s.w.a.get('/companion/check-in').expect(200)).body.checkIn?.kind).not.toBe('MATCH_FOLLOW_UP');
    await ctx.prisma.conversation.update({ where: { id: yes.conversationId as string }, data: { createdAt: new Date(Date.now() - 4 * 86_400_000) } });
    // Twice a week the companion's "how are you finding things?" comes first (ADR 0053): look on
    // a day that isn't one of those.
    const companion = ctx.app.get(CompanionService);
    const days = [0, 1, -1].map((d) => new Date(Date.now() + d * 86_400_000));
    const ci = (await Promise.all(days.map((d) => companion.checkIn(s.w.id, d)))).find((x) => x.checkIn?.kind !== 'CARE')?.checkIn;
    expect(ci).toMatchObject({ kind: 'MATCH_FOLLOW_UP', action: null });
    expect(JSON.stringify(ci)).not.toContain('Musa');
  }, 180_000);

  it('lets you take back a recent "Not now", and only a "Not now"', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'NOT_NOW' }).expect(200);
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    // Undo is Plus (ADR 0065).
    await givePlus(ctx, s.w.id);
    await givePlus(ctx, s.m1.id);
    const second = (await s.w.a.get('/discover/not-now').expect(200)).body;
    expect(second.map((c: { firstName: string }) => c.firstName)).toEqual(['Musa']);
    // Only you see your Not nows.
    expect((await s.m1.a.get('/discover/not-now').expect(200)).body).toHaveLength(0);

    await s.w.a.post(`/discover/${s.m1.id}/undo`).expect(204);
    await s.w.a.post(`/discover/${s.m1.id}/undo`).expect(404);
    expect((await s.w.a.get('/discover').expect(200)).body.cards.map((c: { firstName: string }) => c.firstName)).toEqual(['Musa']);
    expect((await s.w.a.get('/discover/not-now').expect(200)).body).toHaveLength(0);

    // An "Interested" can't be taken back this way.
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200);
    await s.w.a.post(`/discover/${s.m1.id}/undo`).expect(404);
  });

  it('a decline ends quietly', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200);
    await givePlus(ctx, s.m1.id);
    const [i] = (await s.m1.a.get('/interests').expect(200)).body;
    await s.m1.a.post(`/interests/${i.id}/respond`, { accept: false }).expect(200);
    expect((await s.m1.a.get('/interests').expect(200)).body).toHaveLength(0);
    // Wunmi is told nothing, and cannot ask again.
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    expect(await ctx.prisma.conversation.count()).toBe(0);
  });

  it('refuses cards from circles without a pass, and blocks stop everything', async () => {
    const s = await setup();
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(404);
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    // Not shown: refused even with a pass.
    await s.w.a.post(`/discover/${s.m2.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(404);
    await ctx.prisma.block.create({ data: { blockerId: s.m1.id, blockedId: s.w.id } });
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(404);
  });

  it('joining needs a photo and records photo-sharing consent', async () => {
    const r = await person(R);
    const circle = (await r.a.put('/circles/mine', { members: await starters(r) }).expect(200)).body.circle;
    // An account from before ADR 0069, with no photo yet.
    const m = { cookie: await signInNamed(ctx, M1.phone, M1.e164, M1.name, { face: false }) } as Who;
    m.a = api(ctx, m.cookie);
    m.id = await idOf(M1);
    await onboard(ctx, m.cookie);
    await m.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await m.a.patch('/participants/me/basics', { gender: 'MAN', seekingGender: 'WOMAN' }).expect(200);
    await m.a.post('/participants/me/activate').expect(200);
    await befriend(r, m);
    await r.a.post('/circles/mine/members', { userId: m.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    const res = await m.a.post(`/circles/${circle.id}/invite/accept`, {}).expect(409);
    expect(res.body.code).toBe('PHOTO_REQUIRED');
    expect((await m.a.get('/circles/memberships').expect(200)).body[0]).toMatchObject({ status: 'INVITED', invite: { broughtBy: null } });
    await upload(m).expect(200);
    await m.a.post(`/circles/${circle.id}/invite/accept`, { showInCircle: false }).expect(200);
    await m.a.patch(`/circles/${circle.id}/membership`, { showInCircle: true }).expect(200);
    expect(
      await ctx.prisma.consentRecord.count({
        where: { userId: m.id, type: 'PROFILE_PHOTO_DISCLOSURE', withdrawnAt: null },
      }),
    ).toBe(1);
  });

  it('a member brings a friend in, the friend says yes, then the coordinator decides', async () => {
    const s = await setup(true);
    const t = await participant(T, 'WOMAN');
    const o = await person(O);
    // Only friends can be brought in, and only by members.
    await s.m1.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(404);
    await befriend(s.m1, t);
    await befriend(o, t);
    await o.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(404);
    expect((await s.m1.a.get(`/circles/${s.circleId}/bring-in`).expect(200)).body).toEqual([{ userId: t.id, name: 'Tolu', status: null }]);
    await s.m1.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(204);
    expect((await s.m1.a.get(`/circles/${s.circleId}/bring-in`).expect(200)).body[0].status).toBe('ASKED');

    // Nothing reaches the coordinator until Tolu says yes: no request, no card, no photo.
    const photo = (who: Who) => ctx.http().get(`/api/v1/people/${t.id}/photos/0`).set(H).set('Cookie', who.cookie);
    expect((await s.r.a.get('/circles/mine').expect(200)).body.circle.requests).toHaveLength(0);
    await photo(s.r).expect(404);
    const invite = (await t.a.get('/circles/memberships').expect(200)).body[0];
    expect(invite).toMatchObject({ circleName: expect.any(String), status: 'INVITED', invite: { broughtBy: 'Musa' }, browse: false });

    // She says yes: the coordinator sees who brought her and her card, and decides.
    await t.a.post(`/circles/${s.circleId}/invite/accept`, {}).expect(200);
    const req = (await s.r.a.get('/circles/mine').expect(200)).body.circle.requests[0];
    expect(req).toMatchObject({ userId: t.id, broughtBy: 'Musa', person: { firstName: 'Tolu' } });
    await photo(s.r).expect(200);
    await s.r.a.post(`/circles/mine/requests/${req.memberId}`, { decision: 'APPROVE', vouch: 'THROUGH_FRIEND' }).expect(200);
    expect((await t.a.get('/circles/memberships').expect(200)).body[0]).toMatchObject({ status: 'ACTIVE', browse: true });
  });

  it('declining a circle invite is silent and stops repeat asks', async () => {
    const s = await setup(true);
    const t = await participant(T, 'WOMAN');
    await befriend(s.m1, t);
    await s.m1.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(204);
    await t.a.post(`/circles/${s.circleId}/invite/decline`).expect(200);
    expect((await t.a.get('/circles/memberships').expect(200)).body).toEqual([]);
    // Musa sees no difference, and asking again sends nothing.
    expect((await s.m1.a.get(`/circles/${s.circleId}/bring-in`).expect(200)).body[0].status).toBe('ASKED');
    await s.m1.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(204);
    expect((await t.a.get('/circles/memberships').expect(200)).body).toEqual([]);
  });

  it('members browse their own circle without a pass, newcomers first; the coordinator can turn it off', async () => {
    const s = await setup(true);
    // Wunmi is a member: no pass needed.
    let d = (await s.w.a.get('/discover').expect(200)).body;
    expect(d.passes).toEqual([expect.objectContaining({ kind: 'MEMBER', expiresAt: null, left: 1 })]);
    expect(d.cards.map((c: { firstName: string }) => c.firstName)).toEqual(['Musa']);
    // Everyone joined just now, so Musa is new, welcomed by Ronke.
    expect(d.cards[0].newcomer).toEqual({ welcomedBy: 'Ronke' });
    // Her photo of Musa is allowed as a fellow member; an outsider's isn't.
    await ctx.http().get(`/api/v1/people/${s.m1.id}/photos/0`).set(H).set('Cookie', s.w.cookie).expect(200);

    // A second man joins quietly: no ribbon, and not pushed ahead of anyone.
    const t = await participant(T, 'MAN');
    await befriend(s.r, t);
    await s.r.a.post('/circles/mine/members', { userId: t.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await t.a.post(`/circles/${s.circleId}/invite/accept`, { quietEntrance: true }).expect(200);
    await ctx.prisma.circleMember.update({ where: { id: s.ids.m1 }, data: { joinedAt: new Date(Date.now() - 10 * 86_400_000) } });
    d = (await s.w.a.get('/discover').expect(200)).body;
    expect(d.cards.map((c: { firstName: string; newcomer: unknown }) => [c.firstName, c.newcomer]).sort()).toEqual([
      ['Musa', null],
      ['Tolu', null],
    ]);
    // Interested works as a member.
    await s.w.a.post(`/discover/${s.m1.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200);

    // Turned off: back to passes only.
    await s.r.a.put('/circles/mine', { membersBrowse: false }).expect(200);
    d = (await s.w.a.get('/discover').expect(200)).body;
    expect(d.passes).toEqual([]);
    await s.w.a.post(`/discover/${t.id}`, { circleId: s.circleId, action: 'NOT_NOW' }).expect(404);
    await ctx.http().get(`/api/v1/people/${t.id}/photos/0`).set(H).set('Cookie', s.w.cookie).expect(404);
  });

  it('friends: by code only, declining and removing are silent, blocks look like a bad code', async () => {
    const a = await person(R);
    const b = await person(O);
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    expect((await a.a.get('/friends/code').expect(200)).body.code).toBe(code);
    expect((await a.a.post('/friends/requests', { code }).expect(404)).body.code).toBe('FRIEND_CODE'); // your own
    expect((await b.a.post('/friends/requests', { code: 'ZZZZ-ZZZZ' }).expect(404)).body.code).toBe('FRIEND_CODE');
    // Lowercase and a dash are fine.
    await b.a.post('/friends/requests', { code: `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}` }).expect(200);
    const [req] = (await a.a.get('/friends/requests').expect(200)).body;
    expect(req).toMatchObject({ userId: b.id, name: 'Obi' });
    expect((await b.a.get('/friends/requests').expect(200)).body).toEqual([]);
    // Declining is silent: asking again just shows "sent".
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: false }).expect(204);
    expect((await b.a.get('/circles/friends').expect(200)).body).toEqual([]);
    // If the other person also asks, you're friends.
    await b.a.post('/friends/requests', { code }).expect(200);
    const { code: bCode } = (await b.a.get('/friends/code').expect(200)).body;
    expect((await a.a.post('/friends/requests', { code: bCode }).expect(200)).body.status).toBe('FRIENDS');
    expect((await b.a.get('/circles/friends').expect(200)).body).toEqual([expect.objectContaining({ userId: a.id, name: 'Ronke', how: [] })]);
    // Removing is silent too.
    await b.a.del(`/friends/${a.id}`).expect(204);
    expect((await a.a.get('/circles/friends').expect(200)).body).toEqual([]);
    // A block makes the code read as wrong; a reset code replaces the old one.
    await ctx.prisma.block.create({ data: { blockerId: a.id, blockedId: b.id } });
    expect((await b.a.post('/friends/requests', { code }).expect(404)).body.code).toBe('FRIEND_CODE');
    const fresh = (await a.a.post('/friends/code/reset').expect(200)).body.code;
    expect(fresh).not.toBe(code);
  });

  it('visibility: public is open to anyone, friends-only to the coordinator’s friends, private to nobody outside', async () => {
    const s = await setup(true);
    const o = await participant(O, 'MAN');
    // Public (listed): anyone can look at visiting.
    expect((await o.a.get(`/circles/${s.circleId}/visit`).expect(200)).body).toMatchObject({ mode: 'AUTO', blocked: null, pass: null });
    // Friends only: not in Find a Circle, and only for the coordinator's friends (ADR 0033).
    await s.r.a.put('/circles/mine', { visibility: 'FRIENDS' }).expect(200);
    expect((await o.a.get('/circles/directory').expect(200)).body).toEqual([]);
    await o.a.get(`/circles/${s.circleId}/visit`).expect(404);
    await befriend(s.m1, o);
    await o.a.get(`/circles/${s.circleId}/visit`).expect(404); // a member's friend: no trace
    await befriend(s.r, o);
    await o.a.get(`/circles/${s.circleId}/visit`).expect(200);
    // Private: members only.
    await s.r.a.put('/circles/mine', { visibility: 'PRIVATE' }).expect(200);
    await o.a.get(`/circles/${s.circleId}/visit`).expect(404);
    await o.a.post(`/circles/${s.circleId}/visit`).expect(404);
    // Members never "visit" their own circle.
    await s.r.a.put('/circles/mine', { visibility: 'PUBLIC' }).expect(200);
    await s.w.a.get(`/circles/${s.circleId}/visit`).expect(404);
  });

  it('automatic visitor passes: 24 hours, requirements first, and visitors see only members who chose it', async () => {
    const s = await setup(true);
    const o = await participant(O, 'MAN');
    // An ID check is required and he has none: âœ—, nothing granted.
    await s.r.a.put('/circles/mine', { requirements: ['ID_VERIFIED', 'PROFILE_COMPLETE'] }).expect(200);
    let v = (await o.a.get(`/circles/${s.circleId}/visit`).expect(200)).body;
    expect(v.checks).toEqual([
      { key: 'ID_VERIFIED', ok: false },
      { key: 'PROFILE_COMPLETE', ok: true },
    ]);
    expect(v.blocked).toBe('REQUIREMENTS');
    expect((await o.a.post(`/circles/${s.circleId}/visit`).expect(409)).body.code).toBe('VISIT_NOT_POSSIBLE');
    await s.r.a.put('/circles/mine', { requirements: [] }).expect(200);
    v = (await o.a.post(`/circles/${s.circleId}/visit`).expect(200)).body;
    const hours = (new Date(v.pass.expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.5);
    expect(hours).toBeLessThanOrEqual(24);

    // Wunmi and Zara are shown in the circle, but neither chose visitors yet: he sees nobody.
    let d = (await o.a.get('/discover').expect(200)).body;
    expect(d.passes).toEqual([expect.objectContaining({ kind: 'VISITOR' })]);
    expect(d.cards).toEqual([]);
    await o.a.post(`/discover/${s.w2.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(404);
    const photo = () => ctx.http().get(`/api/v1/people/${s.w2.id}/photos/0`).set(H).set('Cookie', o.cookie);
    await photo().expect(404);
    // Zara opts in to visitors.
    await s.w2.a.patch(`/circles/${s.circleId}/membership`, { showToVisitors: true }).expect(200);
    d = (await o.a.get('/discover').expect(200)).body;
    expect(d.cards.map((c: { firstName: string }) => c.firstName)).toEqual(['Zara']);
    await photo().expect(200);
    await o.a.post(`/discover/${s.w2.id}`, { circleId: s.circleId, action: 'INTERESTED' }).expect(200);
    // The coordinator sees the visitor and can end the pass.
    const mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.visitors).toEqual([expect.objectContaining({ userId: o.id, name: 'Obi' })]);
    await s.r.a.del(`/circles/mine/passes/${mine.visitors[0].passId}`).expect(200);
    // Once a month: no second pass straight away.
    expect((await o.a.get(`/circles/${s.circleId}/visit`).expect(200)).body).toMatchObject({ pass: null, blocked: 'RECENT' });
  });

  it('"ask me" visitor passes: the coordinator sees the card and decides; "Not now" is silent', async () => {
    const s = await setup(true);
    const o = await participant(O, 'MAN');
    const t = await participant(T, 'MAN');
    await s.r.a.put('/circles/mine', { visitorPasses: 'ASK' }).expect(200);
    expect((await o.a.post(`/circles/${s.circleId}/visit`).expect(200)).body).toMatchObject({ asked: true, pass: null });
    await t.a.post(`/circles/${s.circleId}/visit`).expect(200);
    let mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.visitRequests.map((x: { name: string }) => x.name).sort()).toEqual(['Obi', 'Tolu']);
    expect(mine.visitRequests[0].person.firstName).toEqual(expect.any(String));
    await ctx.http().get(`/api/v1/people/${o.id}/photos/0`).set(H).set('Cookie', s.r.cookie).expect(200);
    const byName = (n: string) => mine.visitRequests.find((x: { name: string }) => x.name === n).id as string;
    await s.r.a.post(`/circles/mine/visit-requests/${byName('Obi')}`, { approve: false }).expect(200);
    await s.r.a.post(`/circles/mine/visit-requests/${byName('Tolu')}`, { approve: true }).expect(200);
    // Obi still just sees "asked"; Tolu has a pass.
    expect((await o.a.get(`/circles/${s.circleId}/visit`).expect(200)).body).toMatchObject({ asked: true, pass: null });
    expect((await t.a.get(`/circles/${s.circleId}/visit`).expect(200)).body.pass).not.toBeNull();
    mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.visitRequests).toEqual([]);
    // Off: no visiting at all.
    await s.r.a.put('/circles/mine', { visitorPasses: 'OFF' }).expect(200);
    const x = await person(R2);
    expect((await x.a.get(`/circles/${s.circleId}/visit`).expect(200)).body.blocked).toBe('OFF');
  });

  it('entry requirements apply when someone accepts, and the coordinator only sees ticks', async () => {
    const s = await setup(true);
    const t = await participant(T, 'WOMAN');
    await s.r.a.put('/circles/mine', { requirements: ['ID_VERIFIED'] }).expect(200);
    await befriend(s.m1, t);
    await s.m1.a.post(`/circles/${s.circleId}/bring-in`, { userId: t.id }).expect(204);
    const res = await t.a.post(`/circles/${s.circleId}/invite/accept`, {}).expect(422);
    expect(res.body).toMatchObject({ code: 'REQUIREMENTS_NOT_MET' });
    expect(res.body.message).toMatch(/id verified/);
    // Without the requirement she can say yes, and the coordinator sees the checks as ticks only.
    await s.r.a.put('/circles/mine', { requirements: ['PROFILE_COMPLETE', 'INTENTION_SET'] }).expect(200);
    await t.a.post(`/circles/${s.circleId}/invite/accept`, {}).expect(200);
    const req = (await s.r.a.get('/circles/mine').expect(200)).body.circle.requests[0];
    expect(req.checks).toEqual([
      { key: 'PROFILE_COMPLETE', ok: true },
      { key: 'INTENTION_SET', ok: true },
    ]);
  });

  it('friends always see the main photo, and the rest only when that person chose to share it, never what they want', async () => {
    const t = await participant(T, 'WOMAN');
    const o = await participant(O, 'MAN');
    await befriend(o, t);
    const photo = () => ctx.http().get(`/api/v1/people/${t.id}/photos/0`).set(H).set('Cookie', o.cookie);
    const view = async () => (await o.a.get('/circles/friends').expect(200)).body.find((f: { userId: string }) => f.userId === t.id) as { photo: boolean; profile: unknown };
    // Their main photo shows wherever their name does (ADR 0069); the rest of the profile waits for their choice.
    expect((await view()).profile).toBeNull();
    expect((await view()).photo).toBe(true);
    await photo().expect(200);
    expect((await t.a.put('/friends/settings', { shareWithFriends: true }).expect(200)).body).toEqual({ shareWithFriends: true });
    const f = await view();
    expect(f.photo).toBe(true);
    expect(f.profile).toEqual({ age: expect.any(Number), location: expect.any(String), bio: null, interests: expect.any(Array), photoCount: expect.any(Number) });
    expect(JSON.stringify(f)).not.toMatch(/intention|SERIOUS|MARRIAGE/);
    await photo().expect(200);
    // A stranger still sees nothing.
    const x = await participant(R2, 'MAN');
    await ctx.http().get(`/api/v1/people/${t.id}/photos/0`).set(H).set('Cookie', x.cookie).expect(404);
    await t.a.put('/friends/settings', { shareWithFriends: false }).expect(200);
    expect((await view()).profile).toBeNull();
    await photo().expect(200);
    // Someone without a finished profile can't turn it on.
    const y = await person(R3);
    expect((await y.a.put('/friends/settings', { shareWithFriends: true }).expect(409)).body.code).toBe('PROFILE_INCOMPLETE');
  });

  it('Discover shows only the photos someone chose for it (main + up to 2); friends who are shared with see all', async () => {
    const s = await setup(true);
    for (const pos of [1, 2, 3]) await upload(s.w2, pos).expect(200);
    // New photos fill Discover while there's room: 0, 1, 2.
    const me = (await s.w2.a.get('/participants/me').expect(200)).body;
    expect(me.photos.map((x: { discover: boolean }) => x.discover)).toEqual([true, true, true, false]);
    const zara = async () => (await s.m1.a.get('/discover').expect(200)).body.cards.find((c: { userId: string }) => c.userId === s.w2.id) as { photos: number[] };
    expect((await zara()).photos).toEqual([0, 1, 2]);
    const photo = (who: Who, pos: number) => ctx.http().get(`/api/v1/people/${s.w2.id}/photos/${pos}`).set(H).set('Cookie', who.cookie);
    await photo(s.m1, 2).expect(200);
    await photo(s.m1, 3).expect(404);
    // At most three, and the main photo always shows.
    expect((await s.w2.a.put('/participants/me/photos/3/discover', { on: true }).expect(409)).body.code).toBe('DISCOVER_LIMIT');
    expect((await s.w2.a.put('/participants/me/photos/0/discover', { on: false }).expect(409)).body.code).toBe('MAIN_PHOTO');
    await s.w2.a.put('/participants/me/photos/2/discover', { on: false }).expect(200);
    await s.w2.a.put('/participants/me/photos/3/discover', { on: true }).expect(200);
    expect((await zara()).photos).toEqual([0, 1, 3]);
    await photo(s.m1, 2).expect(404);
    await photo(s.m1, 3).expect(200);
    // A friend she shares with sees every photo.
    const o = await participant(O, 'MAN');
    await photo(o, 0).expect(404);
    await befriend(s.w2, o);
    await s.w2.a.put('/friends/settings', { shareWithFriends: true }).expect(200);
    await photo(o, 2).expect(200);
  });

  it("shows circles your friends coordinate, never circles a friend is merely in", async () => {
    const s = await setup();
    const r2 = await person(R2);
    const other = (await r2.a.put('/circles/mine', { visibility: 'FRIENDS', state: 'FCT', members: await starters(r2) }).expect(200)).body.circle;
    // Musa (in Ronke's circle) also joins Tobi's circle.
    await join(other.id, s.m1, r2);
    // Ronke is friends with Musa, a member there: that says nothing about Tobi's circle (ADR 0033).
    expect((await s.r.a.get('/circles/network').expect(200)).body).toEqual([]);
    await s.r.a.get(`/circles/${other.id}/visit`).expect(404);
    await s.r.a.post(`/circles/${other.id}/join`, { shareProfile: true, single: true }).expect(404);
    // Friends with Tobi, she still can't see it while Musa is its only single (ADR 0036)...
    await befriend(s.r, r2);
    expect((await s.r.a.get('/circles/network').expect(200)).body).toEqual([]);
    await s.r.a.get(`/circles/${other.id}/visit`).expect(404);
    expect((await r2.a.get('/circles/directory').expect(200)).body.map((d: { circleId: string }) => d.circleId)).toContain(other.id);
    // ...and once a second single joins, it opens.
    await join(other.id, s.m2, r2);
    const net = (await s.r.a.get('/circles/network').expect(200)).body;
    expect(net).toHaveLength(1);
    expect(net[0]).toMatchObject({ circleId: other.id, ownerKnown: true });
    expect(JSON.stringify(net)).not.toMatch(/Musa/);
    // An outsider knows nobody, and the directory lists only public circles.
    const o = await person(O);
    expect((await o.a.get('/circles/network').expect(200)).body).toEqual([]);
    expect((await o.a.get('/circles/directory').expect(200)).body).toHaveLength(1);
  });

  it('lets someone ask to join; a "Not now" still reads as waiting', async () => {
    const s = await setup();
    const t = await participant(T, 'WOMAN');
    await upload(t).expect(200);
    // A stranger can ask to join a public circle; asking needs the share box ticked.
    await t.a.post(`/circles/${s.circleId}/join`, {}).expect(400);
    await t.a.post(`/circles/${s.circleId}/join`, { shareProfile: true }).expect(400); // must say they're single
    const mine = (await t.a.post(`/circles/${s.circleId}/join`, { note: 'Hello from Yaba', shareProfile: true, single: true }).expect(200)).body;
    expect(mine[0]).toMatchObject({ circleId: s.circleId, status: 'REQUESTED' });
    // Asking twice changes nothing.
    await t.a.post(`/circles/${s.circleId}/join`, { shareProfile: true, single: true }).expect(200);
    const req = (await s.r.a.get('/circles/mine').expect(200)).body.circle.requests[0];
    expect(req).toMatchObject({ userId: t.id, broughtBy: null, relation: 'NOT_MET', note: 'Hello from Yaba' });
    // Their words are stored encrypted, never in plain text.
    const stored = await ctx.prisma.circleMember.findUniqueOrThrow({ where: { id: req.memberId }, select: { noteEncrypted: true } });
    expect(stored.noteEncrypted).toBeTruthy();
    expect(stored.noteEncrypted).not.toContain('Yaba');
    expect(ctx.app.get(CryptoService).decrypt(stored.noteEncrypted!)).toBe('Hello from Yaba');
    // Not now: she never finds out, and asking again doesn't reach the coordinator.
    await s.r.a.post(`/circles/mine/requests/${req.memberId}`, { decision: 'DECLINE' }).expect(200);
    expect((await t.a.get('/circles/memberships').expect(200)).body[0]).toMatchObject({ circleId: s.circleId, status: 'REQUESTED' });
    await t.a.post(`/circles/${s.circleId}/join`, { shareProfile: true, single: true }).expect(200);
    expect((await s.r.a.get('/circles/mine').expect(200)).body.circle.requests).toHaveLength(0);
    // The coordinator can still change their mind and add her as a friend.
    await befriend(s.r, t);
    await s.r.a.post('/circles/mine/members', { userId: t.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await t.a.post(`/circles/${s.circleId}/invite/accept`, {}).expect(200);
    expect((await t.a.get('/circles/memberships').expect(200)).body[0]).toMatchObject({ status: 'ACTIVE' });
    // A stranger can't ask into a private circle, or see it.
    const r2 = await person(R2);
    const hidden = (await r2.a.put('/circles/mine', { visibility: 'PRIVATE', members: await starters(r2) }).expect(200)).body.circle;
    await t.a.post(`/circles/${hidden.id}/join`, { shareProfile: true, single: true }).expect(404);
  });

  it('only singles stay in circles: stepping out of matchmaking leaves them all', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    await s.w.a.post('/participants/me/withdraw').expect(200);
    expect((await s.w.a.get('/circles/memberships').expect(200)).body).toEqual([]);
    const mine = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(mine.members.map((m: { userId: string }) => m.userId)).not.toContain(s.w.id);
    expect(await ctx.prisma.circlePass.count({ where: { seekerId: s.w.id, revokedAt: null } })).toBe(0);
  });

  it('lets a coordinator run several circles, each with its own members and settings', async () => {
    const s = await setup();
    const second = (await s.r.a.post('/circles', { name: 'Book club singles', visibility: 'PRIVATE', members: await starters(s.r) }).expect(200)).body;
    expect(second.circle).toMatchObject({ name: 'Book club singles', visibility: 'PRIVATE' });
    expect(second.members).toEqual([]);
    const owned = (await s.r.a.get('/circles/owned').expect(200)).body;
    expect(owned.map((c: { name: string; members: number }) => [c.name, c.members])).toEqual([
      [expect.any(String), 4],
      ['Book club singles', 0],
    ]);
    const secondId = owned[1].id as string;
    // Musa is in the first; add him to the second too.
    await s.r.a.post(`/circles/mine/members?circle=${secondId}`, { userId: s.m1.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await s.m1.a.post(`/circles/${secondId}/invite/accept`, {}).expect(200);
    const view = (await s.r.a.get(`/circles/mine?circle=${secondId}`).expect(200)).body.circle;
    expect(view.members.map((m: { userId: string }) => m.userId)).toEqual([s.m1.id]);
    // Editing one leaves the other alone.
    await s.r.a.put(`/circles/mine?circle=${secondId}`, { bio: 'Readers only' }).expect(200);
    expect((await s.r.a.get('/circles/mine').expect(200)).body.circle.circle.bio).not.toBe('Readers only');
    expect((await s.r.a.get(`/circles/mine?circle=${secondId}`).expect(200)).body.circle.circle.bio).toBe('Readers only');
    // Nobody else can open or edit it.
    const r2 = await person(R2);
    expect((await r2.a.get(`/circles/mine?circle=${secondId}`).expect(200)).body.circle).toBeNull();
    await r2.a.put(`/circles/mine?circle=${secondId}`, { bio: 'x' }).expect(404);
    // Musa sees both memberships.
    expect((await s.m1.a.get('/circles/memberships').expect(200)).body).toHaveLength(2);
  });

  it('sends a Spotlight only after the friend agrees, to opted-in eligible members, one member at a time', async () => {
    const s = await setup();
    // Musa accepts Spotlights; Kunle does not.
    await s.m1.a.patch(`/circles/${s.circleId}/membership`, { spotlightOptIn: true }).expect(200);
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200);
    expect(await ctx.prisma.interest.count()).toBe(0); // nothing sent yet
    const again = await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w2 }).expect(409);
    expect(again.body.code).toBe('SPOTLIGHT_LIMIT');

    const offer = (await s.w.a.get('/circles/memberships').expect(200)).body[0].spotlightOffer;
    expect(offer).toBeTruthy();
    const sent = (await s.w.a.post(`/circles/spotlights/${offer.id}/accept`).expect(200)).body;
    expect(sent.sent).toBe(1);
    await givePlus(ctx, s.m1.id);
    await givePlus(ctx, s.m2.id);
    const incoming = (await s.m1.a.get('/interests').expect(200)).body;
    expect(incoming).toHaveLength(1);
    expect(incoming[0].source).toBe('SPOTLIGHT');
    expect((await s.m2.a.get('/interests').expect(200)).body).toHaveLength(0);
  });

  it('lets the coordinator withdraw a Spotlight: unanswered cards are taken back', async () => {
    const s = await setup();
    await s.m1.a.patch(`/circles/${s.circleId}/membership`, { spotlightOptIn: true }).expect(200);
    // Withdrawn before they agree: the offer just ends.
    const view = (await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200)).body;
    const offered = view.members.find((m: { memberId: string }) => m.memberId === s.ids.w).spotlight;
    expect(offered).toEqual({ id: expect.any(String), status: 'PROPOSED' });
    await s.r.a.del(`/circles/mine/spotlights/${offered.id}`).expect(200);
    expect((await s.w.a.get('/circles/memberships').expect(200)).body[0].spotlightOffer).toBeNull();
    await s.w.a.post(`/circles/spotlights/${offered.id}/accept`).expect(404);

    // Sent, then withdrawn: the member who hadn't answered stops seeing it.
    await ctx.prisma.spotlight.deleteMany();
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200);
    const offer = (await s.w.a.get('/circles/memberships').expect(200)).body[0].spotlightOffer;
    await s.w.a.post(`/circles/spotlights/${offer.id}/accept`).expect(200);
    await givePlus(ctx, s.m1.id);
    expect((await s.m1.a.get('/interests').expect(200)).body).toHaveLength(1);
    // Only the coordinator can withdraw it.
    await s.m1.a.del(`/circles/mine/spotlights/${offer.id}`).expect(404);
    await s.r.a.del(`/circles/mine/spotlights/${offer.id}`).expect(200);
    expect((await s.m1.a.get('/interests').expect(200)).body).toHaveLength(0);
  });

  it('keeps one member in the Spotlight at a time; withdrawing frees the slot', async () => {
    const s = await setup();
    await s.m1.a.patch(`/circles/${s.circleId}/membership`, { spotlightOptIn: true }).expect(200);
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200);
    const offer = (await s.w.a.get('/circles/memberships').expect(200)).body[0].spotlightOffer;
    await s.w.a.post(`/circles/spotlights/${offer.id}/accept`).expect(200);
    // Still running: nobody else, and the busy member can't be spotlighted twice.
    expect((await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w2 }).expect(409)).body.code).toBe('SPOTLIGHT_LIMIT');
    const view = (await s.r.a.get('/circles/mine').expect(200)).body.circle;
    expect(view.nextSpotlightAt).toBeTruthy();
    // Withdraw it, and the next friend can go straight away.
    await s.r.a.del(`/circles/mine/spotlights/${offer.id}`).expect(200);
    expect((await s.r.a.get('/circles/mine').expect(200)).body.circle.nextSpotlightAt).toBeNull();
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w2 }).expect(200);
    // Once a run ends (7 days after it was sent), the slot is free again.
    await ctx.prisma.spotlight.updateMany({ where: { status: 'PROPOSED' }, data: { status: 'SENT', sentAt: new Date(Date.now() - 8 * 86_400_000) } });
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200);
  });

  it('only the friend can agree to their Spotlight', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/spotlights', { memberId: s.ids.w }).expect(200);
    const spot = await ctx.prisma.spotlight.findFirstOrThrow();
    await s.r.a.post(`/circles/spotlights/${spot.id}/accept`).expect(404);
    await s.m1.a.post(`/circles/spotlights/${spot.id}/accept`).expect(404);
  });

  it('keeps other recommenders and outsiders out of a circle', async () => {
    const s = await setup();
    const r2 = await person(R2);
    await r2.a.put('/circles/mine', { members: await starters(r2) }).expect(200);
    await r2.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(404);
    await r2.a.post(`/circles/mine/requests/${s.ids.m1}`, { decision: 'APPROVE', vouch: 'KNOWN_PERSONALLY' }).expect(404);
    await r2.a.del(`/circles/mine/members/${s.ids.m1}`, { reason: 'NOT_A_FIT' }).expect(404);
    // The coordinator must give a reason; it stays on the record, never with the person.
    await s.r.a.del(`/circles/mine/members/${s.ids.m2}`).expect(400);
    await s.r.a.del(`/circles/mine/members/${s.ids.m2}`, { reason: 'NO_LONGER_SINGLE' }).expect(200);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'circle.member_removed', targetId: s.ids.m2 } });
    expect(log.metadata).toEqual({ reason: 'NO_LONGER_SINGLE' });
    expect(JSON.stringify((await s.m2.a.get('/circles/memberships').expect(200)).body)).not.toContain('NO_LONGER_SINGLE');
    // "Something else" needs the reason typed; it's stored encrypted.
    await s.r.a.del(`/circles/mine/members/${s.ids.w2}`, { reason: 'OTHER' }).expect(400);
    await s.r.a.del(`/circles/mine/members/${s.ids.w2}`, { reason: 'OTHER', note: 'Moved abroad for work' }).expect(200);
    const other = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'circle.member_removed', targetId: s.ids.w2 } });
    expect(JSON.stringify(other.metadata)).not.toContain('Moved abroad');
    expect(ctx.app.get(CryptoService).decrypt((other.metadata as { noteEncrypted: string }).noteEncrypted)).toBe('Moved abroad for work');
    // A member cannot change another member's choices.
    await s.w.a.patch(`/circles/${s.circleId}/membership`, { showInCircle: true }).expect(200); // her own
    expect(
      (await ctx.prisma.circleMember.findFirstOrThrow({ where: { userId: s.m2.id } })).showInCircle,
    ).toBe(false);
  });

  it('leaving a circle hides you and ends your pass', async () => {
    const s = await setup();
    await s.r.a.post('/circles/mine/passes', { memberId: s.ids.w }).expect(200);
    await s.m1.a.post(`/circles/${s.circleId}/leave`).expect(200);
    expect((await s.w.a.get('/discover').expect(200)).body.cards).toHaveLength(0);
    await s.w.a.post(`/circles/${s.circleId}/leave`).expect(200);
    expect((await s.w.a.get('/discover').expect(200)).body.passes).toHaveLength(0);
  });

  it('never lets a recommender match two people who can’t be a match (gender, genotype), without saying why', async () => {
    const s = await setup();
    const people = (await s.r.a.get('/introduction-proposals/people').expect(200)).body;
    const ref = (name: string) => people.find((x: { name: string }) => x.name === name).ref as string;
    // Two men, each looking for a woman.
    const twoMen = await s.r.a.post('/introduction-proposals', { people: [ref('Musa'), ref('Kunle')] }).expect(422);
    expect(twoMen.body.code).toBe('NOT_A_FIT');
    expect(twoMen.body.message).not.toMatch(/gender|genotype/i);
    // Two possible carriers (ADR 0038).
    const crypto = ctx.app.get(CryptoService);
    await ctx.prisma.participantPreferences.updateMany({ where: { userId: { in: [s.w.id, s.m1.id] } }, data: { genotypeEncrypted: crypto.encrypt('AS') } });
    await s.r.a.post('/introduction-proposals', { people: [ref('Wunmi'), ref('Musa')] }).expect(422);
    const misfits = (await s.r.a.get(`/introduction-proposals/people/misfits?ref=${encodeURIComponent(ref('Musa'))}`).expect(200)).body.refs;
    expect(misfits).toEqual(expect.arrayContaining([ref('Kunle'), ref('Wunmi')]));
    expect(misfits).not.toContain(ref('Zara'));
    // AA meets anyone.
    await ctx.prisma.participantPreferences.updateMany({ where: { userId: s.w.id }, data: { genotypeEncrypted: crypto.encrypt('AA') } });
    await s.r.a.post('/introduction-proposals', { people: [ref('Wunmi'), ref('Musa')] }).expect(201);
  });

  it('lets a recommender suggest two circle members for an introduction', async () => {
    const s = await setup();
    const people = (await s.r.a.get('/introduction-proposals/people').expect(200)).body;
    const ref = (name: string) => people.find((x: { name: string }) => x.name === name).ref as string;
    expect(ref('Musa')).toMatch(/^circle:/);
    await s.r.a
      .post('/introduction-proposals', { people: [ref('Wunmi'), ref('Musa')], note: 'You both love books' })
      .expect(201);
  });

  it('keeps photo order with several photos', async () => {
    const w = await participant(W, 'WOMAN');
    await upload(w, 5).expect(200); // past the end: becomes position 1
    const view = (await w.a.get('/participants/me').expect(200)).body;
    expect(view.photos.map((x: { position: number }) => x.position)).toEqual([0, 1]);
    await w.a.post('/participants/me/photos/1/main').expect(200);
    await w.a.del('/participants/me/photos/0').expect(200);
    expect((await w.a.get('/participants/me').expect(200)).body.photos).toHaveLength(1);
  });

  it('never starts a circle without two friends, and closes one nobody is left in (ADR 0036)', async () => {
    const r = await person(R);
    const [a, b] = await starters(r);
    const o = await person(O);
    // Nobody, one friend, or someone who isn't a friend: no circle.
    await r.a.put('/circles/mine', {}).expect(422);
    await r.a.put('/circles/mine', { members: [a] }).expect(422);
    await r.a.put('/circles/mine', { members: [a, { userId: o.id, vouch: 'KNOWN_PERSONALLY' }] }).expect(422);
    await r.a.put('/circles/mine', { members: [a, a] }).expect(422);
    expect((await r.a.get('/circles/mine').expect(200)).body.circle).toBeNull();
    // Two friends: it starts, and both are asked. They say yes themselves.
    const made = (await r.a.put('/circles/mine', { members: [a, b] }).expect(200)).body;
    const circleId = made.circle.id as string;
    expect(made.members).toEqual([]);
    const amaka = await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: 'Amaka' } });
    expect(await ctx.prisma.circleMember.count({ where: { circleId, status: 'INVITED' } })).toBe(2);
    // A "Not now" never closes it: the coordinator would learn the answer.
    const amakaWho = { a: api(ctx, await signInNamed(ctx, p(40, 'Amaka').phone, p(40, 'Amaka').e164, 'Amaka')), id: amaka.id };
    await amakaWho.a.post(`/circles/${circleId}/invite/decline`).expect(200);
    expect(await ctx.prisma.circle.count({ where: { id: circleId } })).toBe(1);
    // Once the last person leaves, it's gone.
    const bolu = await participant(p(41, 'Bolu'), 'WOMAN');
    await bolu.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);
    await bolu.a.post(`/circles/${circleId}/leave`).expect(200);
    expect(await ctx.prisma.circle.count({ where: { id: circleId } })).toBe(0);
    expect((await r.a.get('/circles/mine').expect(200)).body.circle).toBeNull();
  });
});
