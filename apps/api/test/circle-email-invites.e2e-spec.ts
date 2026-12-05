import { fakeJpeg } from './jpeg-fixtures';
import { InvitationDeliveryService } from '../src/nominations/invitation-delivery.service';
import { CircleEmailInvitesService } from '../src/circles/circle-email-invites.service';
import { api, createTestApp, H, onboard, resetDb, signInByEmail, signInNamed, tokenFromLink, type TestContext } from './helpers';

// All people, numbers and addresses are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 910 00${String(n).padStart(2, '0')}`,
  e164: `+23480391000${String(n).padStart(2, '0')}`,
  name,
});
const R = p(1, 'Ronke'); // coordinator
const E = p(2, 'Ebun'); // already on the app
const NEW_EMAIL = 'Tola.New@Example.com';
const EXISTING_EMAIL = 'ebun.member@example.com';

type Api = ReturnType<typeof api>;
interface Who {
  cookie: string;
  a: Api;
  id: string;
}

/** A coordinator invites friends into their circle by email (ADR 0037). */
describe('Circle email invites', () => {
  let ctx: TestContext;
  let delivery: InvitationDeliveryService;
  // Inviting by email was replaced by links (ADR 0041); invites already sent still work.
  let invites: CircleEmailInvitesService;

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    process.env.REQUIRE_ID_VERIFICATION = 'false';
    ctx = await createTestApp();
    delivery = ctx.app.get(InvitationDeliveryService);
    invites = ctx.app.get(CircleEmailInvitesService);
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

  /** Finish setup with a photo: the only way to say yes to a circle. */
  async function finishSetup(w: Who) {
    await onboard(ctx, w.cookie);
    await w.a.patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] }).expect(200);
    await w.a.patch('/participants/me/basics', { gender: 'WOMAN', seekingGender: 'MAN' }).expect(200);
    await w.a.post('/participants/me/activate').expect(200);
    await ctx.http().put('/api/v1/participants/me/photos/0').set(H).set('Cookie', w.cookie).set('Content-Type', 'image/jpeg').send(fakeJpeg(1080, 1350)).expect(200);
  }

  /** A coordinator with a circle (started with two friends, ADR 0036). */
  async function coordinator() {
    const r = await named(R);
    const members: { userId: string; vouch: 'KNOWN_PERSONALLY' }[] = [];
    for (const [i, name] of ['Amaka', 'Bolu'].entries()) {
      const f = await named(p(40 + i, name));
      const { code } = (await r.a.get('/friends/code').expect(200)).body;
      await f.a.post('/friends/requests', { code }).expect(200);
      const req = (await r.a.get('/friends/requests').expect(200)).body.find((x: { userId: string }) => x.userId === f.id);
      await r.a.post(`/friends/requests/${req.id}/respond`, { accept: true }).expect(204);
      members.push({ userId: f.id, vouch: 'KNOWN_PERSONALLY' });
    }
    const circleId = (await r.a.put('/circles/mine', { state: 'LAGOS', members }).expect(200)).body.circle.id as string;
    return { r, circleId };
  }

  /** Sends the queued email and returns the private link's token. */
  async function deliver(address: string) {
    const inv = await ctx.prisma.invitation.findFirstOrThrow({ where: { sendCount: 0 }, orderBy: { createdAt: 'desc' } });
    await expect(delivery.deliverEmail({ invitationId: inv.id, sendNumber: 1 })).resolves.toBe('SENT');
    const mail = ctx.email.latestFor(address.toLowerCase())!;
    return tokenFromLink(mail.text.match(/https:\/\/\S+/)![0]);
  }

  it('invites someone new: the link points to the app, and they join once set up with a photo', async () => {
    const { r, circleId } = await coordinator();
    const list = (await invites.create(r.id, { name: 'Tola', email: NEW_EMAIL }));
    expect(list).toEqual([expect.objectContaining({ name: 'Tola', status: 'INVITED' })]);

    const token = await deliver(NEW_EMAIL);
    const view = (await ctx.http().post('/api/v1/invitations/view').set(H).send({ token }).expect(200)).body;
    expect(view.circle).toEqual({ name: 'Ronke’s circle' });

    // They sign up with the invited address: the invite is waiting in the app.
    const t = await who(await signInByEmail(ctx, NEW_EMAIL));
    const mine = (await t.a.get('/circles/memberships').expect(200)).body;
    expect(mine).toEqual([expect.objectContaining({ circleId, status: 'INVITED' })]);

    // Not until their details and photo are in.
    expect((await t.a.post(`/circles/${circleId}/invite/accept`, {}).expect(422)).body.code).toBe('NOT_READY');
    await finishSetup(t);
    await t.a.post(`/circles/${circleId}/invite/accept`, {}).expect(200);

    const members = (await r.a.get('/circles/mine').expect(200)).body.circle.members;
    expect(members.map((m: { userId: string }) => m.userId)).toContain(t.id);
    expect((await r.a.get('/circles/mine/email-invites').expect(200)).body).toEqual([expect.objectContaining({ status: 'JOINED' })]);
    // Saying yes also made them friends with the coordinator.
    const [lowId, highId] = [r.id, t.id].sort();
    expect(await ctx.prisma.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } })).toBe(1);
  });

  it('never tells the coordinator whether the address already had an account, or that they said no', async () => {
    const { r, circleId } = await coordinator();
    const e = await who(await signInByEmail(ctx, EXISTING_EMAIL));
    await e.a.patch('/auth/me', { preferredName: E.name }).expect(200);

    const fresh = (await invites.create(r.id, { name: 'Tola', email: NEW_EMAIL }));
    const known = (await invites.create(r.id, { name: 'Ebun', email: EXISTING_EMAIL }));
    const shape = (xs: { name: string | null; status: string }[]) => xs.map(({ name, status }) => ({ name, status }));
    expect(shape(known)).toEqual([{ name: 'Ebun', status: 'INVITED' }, ...shape(fresh)]);

    // They open the link in the app: a circle invite for them to answer.
    const token = await deliver(EXISTING_EMAIL);
    expect((await e.a.post('/circles/email-invites/claim', { token }).expect(200)).body).toEqual({ circleId });
    await e.a.post(`/circles/${circleId}/invite/decline`).expect(200);
    // Still just "Invited" to the coordinator.
    const after = (await r.a.get('/circles/mine/email-invites').expect(200)).body;
    expect(after.find((x: { name: string }) => x.name === 'Ebun').status).toBe('INVITED');
    // The link is used up for anyone else.
    const o = await named(p(9, 'Obi'));
    await o.a.post('/circles/email-invites/claim', { token }).expect(404);
  });

  it('lets the coordinator take an invite back, in the app too', async () => {
    const { r, circleId } = await coordinator();
    const [inv] = (await invites.create(r.id, { name: 'Tola', email: NEW_EMAIL }));
    await deliver(NEW_EMAIL);
    const t = await who(await signInByEmail(ctx, NEW_EMAIL));
    expect((await t.a.get('/circles/memberships').expect(200)).body).toHaveLength(1);

    expect((await r.a.post(`/circles/mine/email-invites/${inv!.id}/withdraw`).expect(200)).body).toEqual([]);
    expect((await t.a.get('/circles/memberships').expect(200)).body).toEqual([]);
    expect(await ctx.prisma.circleMember.count({ where: { circleId, userId: t.id } })).toBe(0);
  });

  it('no longer takes new email invites, and only claims real links', async () => {
    await coordinator();
    const o = await named(p(9, 'Obi'));
    await o.a.post('/circles/mine/email-invites', { name: 'Tola', email: NEW_EMAIL }).expect(404);
    await o.a.post('/circles/email-invites/claim', { token: 'x'.repeat(43) }).expect(404);
  });
});
