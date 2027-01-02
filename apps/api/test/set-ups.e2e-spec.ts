import { fakeJpeg } from './jpeg-fixtures';
import { InvitationDeliveryService } from '../src/nominations/invitation-delivery.service';
import { ProfileDraftsService } from '../src/circles/profile-drafts.service';
import { api, createTestApp, dobForAge, givePlus, H, onboard, resetDb, signInByEmail, signInNamed, type TestContext } from './helpers';

const tokenFromLink = (link: string) => link.split('/s/')[1]!;

// All people, numbers and addresses are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 920 00${String(n).padStart(2, '0')}`,
  e164: `+23480392000${String(n).padStart(2, '0')}`,
  name,
});
const R = p(1, 'Ronke'); // coordinator
const FRIEND_EMAIL = 'Ada.Shy@Example.com';
const ADA = FRIEND_EMAIL.toLowerCase();

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

const ANSWERS = {
  confirmAdultAndSingle: true,
  acceptTerms: true,
  gender: 'WOMAN',
  dateOfBirth: dobForAge(30),
  state: 'LAGOS',
  intention: 'SERIOUS_RELATIONSHIP',
  ageMin: 25,
  ageMax: 42,
  hasChildren: false,
  wantsChildren: 'YES',
  smoking: 'NEVER',
  drinking: 'SOCIALLY',
};

/** A coordinator sets up a friend's profile; the friend says yes by email (ADR 0055). */
describe('Set up a friend’s profile', () => {
  let ctx: TestContext;
  let delivery: InvitationDeliveryService;
  let drafts: ProfileDraftsService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    ctx = await createTestApp();
    delivery = ctx.app.get(InvitationDeliveryService);
    drafts = ctx.app.get(ProfileDraftsService);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    process.env.REQUIRE_ID_VERIFICATION = 'true';
    await ctx.app.close();
  });
  beforeEach(() => resetDb(ctx));

  const who = async (cookie: string): Promise<Who> => {
    const a = api(ctx, cookie);
    return { cookie, a, id: (await a.get('/auth/me').expect(200)).body.id as string };
  };
  const named = async (x: Person) => who(await signInNamed(ctx, x.phone, x.e164, x.name));
  const pub = (path: string, body: object) => ctx.http().post(`/api/v1/set-ups/${path}`).set(H).send(body);

  async function befriend(a: Who, b: Who) {
    const { code } = (await a.a.get('/friends/code').expect(200)).body;
    await b.a.post('/friends/requests', { code }).expect(200);
    const req = (await a.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === b.id);
    await a.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
  }

  /** A single man, set up, who joined Ronke's circle. */
  async function member(r: Who, circleId: string) {
    const m = await named(p(30, 'Musa'));
    await onboard(ctx, m.cookie);
    await m.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await m.a.patch('/participants/me/basics', { gender: 'MAN', seekingGender: 'WOMAN' }).expect(200);
    await m.a.post('/participants/me/activate').expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', m.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    await befriend(r, m);
    await r.a.post('/circles/mine/members', { userId: m.id, vouch: 'KNOWN_PERSONALLY' }).expect(200);
    await m.a.post(`/circles/${circleId}/invite/accept`, { showInCircle: true }).expect(200);
    return m;
  }

  /** A coordinator with a circle (started with two friends, ADR 0036). */
  async function coordinator() {
    const r = await named(R);
    const members: { userId: string; vouch: 'KNOWN_PERSONALLY' }[] = [];
    for (const [i, name] of ['Amaka', 'Bolu'].entries()) {
      const f = await named(p(40 + i, name));
      await befriend(r, f);
      members.push({ userId: f.id, vouch: 'KNOWN_PERSONALLY' });
    }
    const circleId = (await r.a.put('/circles/mine', { state: 'LAGOS', members }).expect(200)).body.circle.id as string;
    return { r, circleId };
  }

  /** Photo, then name and email; returns the private link's token from the email. */
  async function setUp(r: Who, email = FRIEND_EMAIL) {
    const { id } = (await ctx.http().put('/api/v1/circles/mine/set-ups/photo').set(H).set('Cookie', r.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200)).body;
    const list = (await r.a.post(`/circles/mine/set-ups/${id}/send`, { name: 'Ada', email, message: 'Kind, funny, loves jollof' }).expect(200)).body;
    expect(list).toContainEqual(expect.objectContaining({ id, name: null, status: 'WAITING' }));
    const inv = await ctx.prisma.invitation.findFirstOrThrow({ where: { sendCount: 0 }, orderBy: { createdAt: 'desc' } });
    await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe('SENT');
    const mail = ctx.email.latestFor(email.toLowerCase())!;
    expect(mail.subject).toBe('Ronke set up a profile for you');
    expect(mail.text).toContain('Nothing is shown to anyone unless you say yes');
    const link = mail.text.match(/https:\/\/\S+/)![0];
    expect(link).toContain('/s/');
    return { id, token: tokenFromLink(link) };
  }

  it('shows nothing until the friend says yes by email; then only in that circle, labelled, and nobody can message it', async () => {
    const { r, circleId } = await coordinator();
    const m = await member(r, circleId);
    const { token } = await setUp(r);

    // Before a yes: nothing exists but the draft, and nobody else can see it.
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(0);
    const view = (await pub('view', { token }).expect(200)).body;
    expect(view).toEqual(expect.objectContaining({ firstName: 'Ada', coordinatorName: 'Ronke', status: 'OPEN', message: 'Kind, funny, loves jollof' }));
    const photo = await pub('photo', { token }).expect(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');

    // Their own answers, and a yes.
    expect((await pub('show', { token, ...ANSWERS, dateOfBirth: dobForAge(17) }).expect(422)).body.code).toBe('UNDER_18');
    await pub('show', { token, ...ANSWERS, acceptTerms: false }).expect(400);
    const shown = (await pub('show', { token, ...ANSWERS }).expect(200)).body;
    expect(shown.outcome).toBe('SHOWN');
    expect((await pub('show', { token, ...ANSWERS }).expect(409)).body.code).toBe('INVITATION_CLOSED');
    expect((await pub('view', { token }).expect(200)).body.status).toBe('SHOWN');
    expect((await r.a.get('/circles/mine/set-ups').expect(200)).body).toEqual([expect.objectContaining({ name: 'Ada', status: 'SHOWN' })]);

    // Consents are recorded as their own answers.
    const hosted = await ctx.prisma.user.findFirstOrThrow({ where: { hostedAt: { not: null } }, include: { consents: true, sessions: true } });
    expect(hosted.consents.map((x) => x.type).sort()).toEqual(['ACCOUNT_REGISTRATION', 'MATCHMAKING_PARTICIPATION', 'PREFERENCE_PROCESSING', 'PROFILE_PHOTO_DISCLOSURE']);
    expect(hosted.consents.every((x) => x.source === 'HOSTED_PROFILE')).toBe(true);
    expect(hosted.sessions).toHaveLength(0);

    // The member sees her, labelled as set up by Ronke; no messaging.
    const people = (await m.a.get(`/circles/${circleId}/people`).expect(200)).body.members as { card: { userId: string; vouch: string; setUpBy: string | null } }[];
    const ada = people.find((x) => x.card.userId === hosted.id)!;
    expect(ada.card).toEqual(expect.objectContaining({ vouch: 'Profile set up by Ronke', setUpBy: 'Ronke' }));
    await m.a.post(`/circles/${circleId}/people/${hosted.id}/message`, {}).expect(404);

    // Never anywhere else: not to visitors, not in open Discover, not in Spotlight or Match Two Members.
    const row = await ctx.prisma.circleMember.findFirstOrThrow({ where: { userId: hosted.id } });
    expect(row.showToVisitors).toBe(false);
    expect((await ctx.prisma.matchmakingPoolSetting.findUniqueOrThrow({ where: { userId: hosted.id } })).status).toBe('OPTED_OUT');
    expect((await r.a.post('/circles/mine/spotlights', { memberId: row.id }).expect(409)).body.code).toBe('NOT_READY');
    const suggestable = (await r.a.get('/introduction-proposals/people').expect(200)).body as { userId?: string }[];
    expect(suggestable.some((x) => x.userId === hosted.id)).toBe(false);
  });

  it('emails her at most once a day when someone is interested, never saying who; signing up makes it hers', async () => {
    const { r, circleId } = await coordinator();
    const m = await member(r, circleId);
    const { token, id } = await setUp(r);
    await pub('show', { token, ...ANSWERS }).expect(200);
    const hosted = await ctx.prisma.user.findFirstOrThrow({ where: { hostedAt: { not: null } } });

    await m.a.post(`/discover/${hosted.id}`, { circleId, action: 'INTERESTED' }).expect(200);
    // No in-app nudges for a hosted profile: only the daily email.
    expect(await ctx.prisma.notification.count({ where: { userId: hosted.id } })).toBe(0);

    const toAda = () => ctx.email.list().filter((x) => x.to === ADA).length;
    const before = toAda();
    const noonLagos = new Date(Date.UTC(2026, 11, 10, 11, 0));
    expect((await drafts.sweep(noonLagos)).digests).toBe(1);
    const mail = ctx.email.latestFor(ADA)!;
    expect(mail.subject).toMatch(/1 person in .* is interested/);
    expect(mail.text).not.toContain('Musa');
    // Not again the same day, and never at night.
    expect((await drafts.sweep(new Date(noonLagos.getTime() + 3_600_000))).digests).toBe(0);
    expect((await drafts.sweep(new Date(Date.UTC(2026, 11, 12, 1, 0)))).digests).toBe(0);
    expect(toAda()).toBe(before + 1);
    // The link in it opens the same page.
    const manage = tokenFromLink(mail.text.match(/https:\/\/\S+/)![0]);
    expect((await pub('view', { token: manage }).expect(200)).body).toEqual(expect.objectContaining({ status: 'SHOWN', interested: 1 }));

    // She signs up with the invited address: the hosted account becomes hers.
    const ada = await who(await signInByEmail(ctx, FRIEND_EMAIL));
    expect(ada.id).toBe(hosted.id);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: ada.id } })).hostedAt).toBeNull();
    await givePlus(ctx, ada.id); // the Likes list is Plus (ADR 0065)
    expect((await ada.a.get('/interests').expect(200)).body).toHaveLength(1);
    expect((await r.a.get('/circles/mine/set-ups').expect(200)).body).toEqual([expect.objectContaining({ id, status: 'JOINED' })]);
    const [lowId, highId] = [r.id, ada.id].sort();
    expect(await ctx.prisma.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } })).toBe(1);
    expect((await pub('view', { token }).expect(200)).body.status).toBe('CLOSED');
  });

  it('"Hide my profile" deletes it at once; the coordinator still only sees Waiting', async () => {
    const { r } = await coordinator();
    const { token } = await setUp(r);
    await pub('show', { token, ...ANSWERS }).expect(200);
    const hostedId = (await ctx.prisma.user.findFirstOrThrow({ where: { hostedAt: { not: null } } })).id;

    await pub('hide', { token, doNotContactAgain: true }).expect(200);
    expect(await ctx.prisma.user.count({ where: { id: hostedId } })).toBe(0);
    expect(await ctx.prisma.circleMember.count({ where: { userId: hostedId } })).toBe(0);
    expect((await pub('view', { token }).expect(200)).body.status).toBe('CLOSED');
    await pub('photo', { token }).expect(404);
    expect(await kept()).toEqual(GONE);
    // Shown → hidden reads "Waiting" until the invite expires: the coordinator never sees a no.
    expect((await r.a.get('/circles/mine/set-ups').expect(200)).body).toEqual([expect.objectContaining({ status: 'WAITING' })]);
    // And she asked not to be contacted again.
    const { id } = (await ctx.http().put('/api/v1/circles/mine/set-ups/photo').set(H).set('Cookie', r.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200)).body;
    expect((await r.a.post(`/circles/mine/set-ups/${id}/send`, { name: 'Ada', email: FRIEND_EMAIL }).expect(422)).body.code).toBe('INVITATION_NOT_POSSIBLE');
  });

  it('an address that already has an account answers in the app; nothing is shown from the page', async () => {
    const { r } = await coordinator();
    await signInByEmail(ctx, FRIEND_EMAIL);
    const { token } = await setUp(r);
    expect((await pub('show', { token, ...ANSWERS }).expect(200)).body).toEqual({ outcome: 'OPEN_APP' });
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(0);
    expect((await r.a.get('/circles/mine/set-ups').expect(200)).body).toEqual([expect.objectContaining({ status: 'WAITING' })]);
  });

  /** Everything stored about the friend for this set-up, apart from the invite's keyed fingerprint. */
  const kept = async () =>
    (await ctx.prisma.nomination.findMany({ where: { circleId: { not: null } }, include: { draft: true } })).map((n) => ({
      name: n.nomineeNameEncrypted,
      email: n.contactEncrypted,
      note: n.messageEncrypted,
      photo: n.draft?.photoEncrypted || null,
    }));
  const GONE = [{ name: null, email: null, note: null, photo: null }];

  it('a "no" deletes the photo, name, email and note at once, and the coordinator can’t tell', async () => {
    const { r } = await coordinator();
    const { token, id } = await setUp(r);
    const lists = async () => ({
      setUps: (await r.a.get('/circles/mine/set-ups').expect(200)).body,
      nominations: (await r.a.get('/nominations').expect(200)).body,
      invites: (await r.a.get('/circles/mine/email-invites').expect(200)).body,
    });
    const before = await lists();
    expect(before.setUps).toEqual([expect.objectContaining({ id, name: null, status: 'WAITING' })]);

    await pub('hide', { token }).expect(200);
    expect(await kept()).toEqual(GONE);
    expect(await lists()).toEqual(before);
    await pub('photo', { token }).expect(404);
    await pub('show', { token, ...ANSWERS }).expect(409);

    // The bare row goes when the invite would have run out.
    await drafts.sweep(new Date(Date.now() + 15 * 86_400_000));
    expect(await ctx.prisma.profileDraft.count()).toBe(0);
  });

  it('no answer by the deadline deletes everything; until then it only waits', async () => {
    const { r } = await coordinator();
    const { token } = await setUp(r);
    await drafts.sweep(new Date(Date.now() + 13 * 86_400_000));
    expect((await kept())[0]!.photo).not.toBeNull();
    expect((await pub('view', { token }).expect(200)).body.status).toBe('OPEN');

    expect((await drafts.sweep(new Date(Date.now() + 15 * 86_400_000))).forgotten).toBe(1);
    expect(await kept()).toEqual(GONE);
    expect(await ctx.prisma.profileDraft.count()).toBe(0);
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(0);
    await pub('show', { token, ...ANSWERS }).expect(404);
    expect((await r.a.get('/circles/mine/set-ups').expect(200)).body).toEqual([]);
  });

  it('the coordinator can take it back; strangers get nothing; unsent photos and ended profiles are cleaned up', async () => {
    const { r } = await coordinator();
    const { token, id } = await setUp(r);
    const stranger = await named(p(50, 'Kola'));
    await stranger.a.del(`/circles/mine/set-ups/${id}`).expect(404);
    await pub('view', { token: 'x'.repeat(43) }).expect(404);

    // Shown, then 30 days pass without signing up: removed.
    await pub('show', { token, ...ANSWERS }).expect(200);
    const later = new Date(Date.now() + 31 * 86_400_000);
    expect((await drafts.sweep(later)).expired).toBe(1);
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(0);

    // A photo never sent on goes after a day.
    await ctx.http().put('/api/v1/circles/mine/set-ups/photo').set(H).set('Cookie', r.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
    expect((await drafts.sweep(new Date(Date.now() + 2 * 86_400_000))).unsent).toBe(1);

    // Taking one back that is shown deletes it.
    const second = await setUp(r, 'second.friend@example.com');
    await pub('show', { token: second.token, ...ANSWERS }).expect(200);
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(1);
    await r.a.del(`/circles/mine/set-ups/${second.id}`).expect(200);
    expect(await ctx.prisma.user.count({ where: { hostedAt: { not: null } } })).toBe(0);
    expect((await pub('view', { token: second.token }).expect(404)).body.code).toBe('INVITATION_NOT_FOUND');
  });
});
