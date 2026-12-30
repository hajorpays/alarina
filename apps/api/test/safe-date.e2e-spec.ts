import { pairKey } from '@alarina/shared';
import { api, createTestApp, H, resetDb, signInByEmail, signInNamed, type TestContext } from './helpers';
import { DatePlansService } from '../src/date-plans/date-plans.service';
import { MockPushProvider } from '../src/push/mock-push.provider';
import { ConversationsService } from '../src/conversations/conversations.service';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 978 00${String(n).padStart(2, '0')}`,
  e164: `+23480397800${String(n).padStart(2, '0')}`,
  name,
});
const T = p(1, 'Tolu'); // on the date, shares it
const D = p(2, 'Dayo'); // on the date
const A = p(3, 'Ada'); // Tolu's safety friend
const S = p(4, 'Segun'); // a stranger to all of them

type Api = ReturnType<typeof api>;
interface Who {
  a: Api;
  id: string;
  cookie: string;
}
const HOUR = 3_600_000;

/** Safe First Date (ADR 0078). */
describe('Safe First Date', () => {
  let ctx: TestContext;
  let plans: DatePlansService;
  const pushes = () => ctx.app.get(MockPushProvider);
  jest.setTimeout(120_000);

  beforeAll(async () => {
    ctx = await createTestApp();
    plans = ctx.app.get(DatePlansService);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    pushes().clear();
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
  /** Tolu and Dayo matched (an open match chat); Ada is Tolu's friend; Segun knows nobody. */
  async function setup() {
    const t = await person(T);
    const d = await person(D);
    const a = await person(A);
    const s = await person(S);
    await befriend(t, a);
    // A confirmed match between them, as two "Interested"s in a circle would make.
    const proposal = await ctx.prisma.introductionProposal.create({
      data: { type: 'CIRCLE_MATCH', status: 'CONFIRMED', pairKey: pairKey(t.id, d.id), activatedAt: new Date(), confirmedAt: new Date(), expiresAt: new Date(Date.now() + 30 * 24 * HOUR) },
    });
    const conv = await ctx.prisma.conversation.create({
      data: { kind: 'MATCH', proposalId: proposal.id, members: { create: [{ userId: t.id }, { userId: d.id }] } },
    });
    await t.a.post(`/conversations/${conv.id}/agree`).expect(200);
    await d.a.post(`/conversations/${conv.id}/agree`).expect(200);
    return { t, d, a, s, convId: conv.id };
  }
  const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
  /** Moves a plan's start into the past, as if time had passed. */
  async function startedAgo(planId: string, hours: number) {
    const startsAt = new Date(Date.now() - hours * HOUR);
    await ctx.prisma.datePlan.update({ where: { id: planId }, data: { startsAt } });
    await ctx.prisma.datePlanShare.updateMany({ where: { planId }, data: { askAt: new Date(startsAt.getTime() + 3 * HOUR) } });
  }

  it("a plan is a card in the chat that needs the other person's yes", async () => {
    const { t, d, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: '  Nok by Alara,   VI ' }).expect(201)).body;
    // Each side learns who the other person is, so the friend picker can leave them out.
    expect(plan.withUserId).toBe(d.id);
    expect(plan).toMatchObject({ mine: true, state: 'WAITING', place: 'Nok by Alara, VI', canConfirm: false, canShare: false });

    // It sits in the chat as its own message, after which both see the card.
    const chat = (await d.a.get(`/conversations/${convId}/messages`).expect(200)).body;
    expect(chat.messages.at(-1)).toMatchObject({ kind: 'DATE_PLAN', text: plan.id, mine: false });
    const theirs = (await d.a.get(`/conversations/${convId}/date-plans`).expect(200)).body;
    expect(theirs[0]).toMatchObject({ id: plan.id, mine: false, canConfirm: true });

    // Nobody can agree to their own plan, and nobody outside the chat can see or touch it.
    await t.a.post(`/date-plans/${plan.id}/confirm`).expect(409);
    const s = await person(S);
    await s.a.get(`/conversations/${convId}/date-plans`).expect(404);
    await s.a.post(`/date-plans/${plan.id}/confirm`).expect(404);

    const agreed = (await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201)).body;
    expect(agreed).toMatchObject({ state: 'CONFIRMED', canShare: true });
    // The place is stored encrypted.
    const row = await ctx.prisma.datePlan.findUniqueOrThrow({ where: { id: plan.id } });
    expect(row.placeEncrypted).not.toContain('Nok');
  });

  it('rejects places that are too long, times in the past and friend chats', async () => {
    const { t, a, convId } = await setup();
    await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(5), place: 'x'.repeat(81) }).expect(422);
    await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(-2), place: 'Terra Kulture' }).expect(422);
    const friendChat = (await t.a.post(`/conversations/friends/${a.id}`).expect(200)).body.conversationId;
    await t.a.post(`/conversations/${friendChat}/date-plans`, { startsAt: inHours(5), place: 'Terra Kulture' }).expect(404);
  });

  it('a new card replaces one not yet started; the old one reads as changed', async () => {
    const { t, d, convId } = await setup();
    const first = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${first.id}/confirm`).expect(201);
    const second = (await d.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(48), place: 'Hard Rock Cafe' }).expect(201)).body;
    const cards = (await t.a.get(`/conversations/${convId}/date-plans`).expect(200)).body as Array<{ id: string; state: string }>;
    expect(cards.find((c) => c.id === first.id)?.state).toBe('CHANGED');
    expect(cards.find((c) => c.id === second.id)?.state).toBe('WAITING');
  });

  it('sharing shows the friend only the plan, never the chat; strangers and the date are refused', async () => {
    const { t, d, a, s, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Nok by Alara, VI' }).expect(201)).body;
    // Not before both have agreed.
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(409);
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    // Only a friend, and never the date themselves.
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: s.id }).expect(404);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: d.id }).expect(422);

    await a.a.post('/notifications/push-devices', { token: 'ExponentPushToken[adaDevice0001xyz]', platform: 'IOS' }).expect(204);
    const shared = (await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201)).body;
    expect(shared.sharedWith).toEqual({ userId: a.id, name: 'Ada' });
    // The date is told someone knows, never who.
    const forDayo = (await d.a.get(`/conversations/${convId}/date-plans`).expect(200)).body[0];
    expect(forDayo.otherShared).toBe(true);
    expect(JSON.stringify(forDayo)).not.toContain(a.id);

    // Ada was told on her phone, discreetly: no date, no match's name, no place, no ids.
    const told = pushes().list()[0];
    expect(told).toMatchObject({ body: 'Tolu shared plans with you', url: '/safe-date' });
    expect(`${told?.title} ${told?.body}`).not.toMatch(/Dayo|Nok|\bdate\b/i);
    expect(told?.url).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);

    const home = (await a.a.get('/date-plans/home').expect(200)).body;
    expect(home.watching).toHaveLength(1);
    const watch = home.watching[0];
    expect(watch).toMatchObject({ step: 'PLANNED', sharer: { userId: t.id, name: 'Tolu' } });
    expect(watch.details).toMatchObject({ place: 'Nok by Alara, VI', date: { userId: d.id, firstName: 'Dayo' } });
    // Nothing from the chat, and no way into it.
    await a.a.get(`/conversations/${convId}/messages`).expect(404);
    await a.a.get(`/conversations/${convId}/date-plans`).expect(404);
    // Someone else can't open Ada's view.
    await s.a.get(`/date-plans/watching/${watch.id}`).expect(404);
    await d.a.get(`/date-plans/watching/${watch.id}`).expect(404);
  });

  it("the safety friend sees the date's main photo while the plan runs, then no longer", async () => {
    const { t, d, a, s, convId } = await setup();
    const photo = (who: Who) => who.a.get(`/people/${d.id}/photos/0`);
    await photo(a).expect(404);

    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    await photo(a).expect(200);
    // The main photo only, and only for Ada.
    await a.a.get(`/people/${d.id}/photos/1`).expect(404);
    await photo(s).expect(404);
    // Home safe: the details and the photo are gone for Ada.
    await t.a.post(`/date-plans/${plan.id}/check-in`, { safe: true }).expect(201);
    await photo(a).expect(404);
    const watch = (await a.a.get('/date-plans/home').expect(200)).body.watching[0];
    expect(watch).toMatchObject({ step: 'SAFE', details: null });
  });

  it('Home safe? is asked, asked again, then the friend is nudged once', async () => {
    const { t, d, a, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    await t.a.post('/notifications/push-devices', { token: 'ExponentPushToken[toluDevice0001xyz]', platform: 'IOS' }).expect(204);
    await a.a.post('/notifications/push-devices', { token: 'ExponentPushToken[adaDevice0001xyz]', platform: 'IOS' }).expect(204);
    pushes().clear();

    // Not yet: the ask comes 3 hours after the start.
    await startedAgo(plan.id, 1);
    expect((await plans.sweep()).asked).toBe(0);

    await startedAgo(plan.id, 3.1);
    expect((await plans.sweep()).asked).toBe(1);
    const ask = pushes().list()[0];
    expect(ask).toMatchObject({ body: 'How did tonight go? Tap to check in.', url: '/safe-date', category: 'safeDateCheckIn' });
    // The same step never goes twice.
    expect((await plans.sweep()).asked).toBe(0);

    const share = await ctx.prisma.datePlanShare.findFirstOrThrow();
    await ctx.prisma.datePlanShare.update({ where: { id: share.id }, data: { askedAt: new Date(Date.now() - 46 * 60_000) } });
    expect((await plans.sweep()).asked).toBe(1);
    expect((await plans.sweep()).nudged).toBe(0);

    await ctx.prisma.datePlanShare.update({ where: { id: share.id }, data: { secondAskAt: new Date(Date.now() - 16 * 60_000) } });
    const r = await plans.sweep();
    expect(r.nudged).toBe(1);
    const late = pushes().list()[0];
    expect(late).toMatchObject({ body: "Tolu hasn't checked in yet. Maybe send a message.", url: '/safe-date' });
    expect(late?.token).toContain('adaDevice');
    expect(JSON.stringify(late)).not.toMatch(/Dayo|Terra/);
    expect((await plans.sweep()).nudged).toBe(0);

    // Ada sees Tolu is still out; then Tolu checks in.
    expect((await a.a.get('/date-plans/home').expect(200)).body.watching[0].step).toBe('OUT');
    await t.a.post(`/date-plans/${plan.id}/check-in`, { safe: true }).expect(201);
    expect((await a.a.get('/date-plans/home').expect(200)).body.watching[0].step).toBe('SAFE');
  });

  it('"Still out" asks again an hour later', async () => {
    const { t, d, a, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    await startedAgo(plan.id, 3.2);
    await plans.sweep();
    const view = (await t.a.post(`/date-plans/${plan.id}/check-in`, { safe: false }).expect(201)).body;
    expect(view.checkIn.state).toBe('NOT_YET');
    expect(Date.parse(view.checkIn.askAt)).toBeGreaterThan(Date.now() + 55 * 60_000);
    expect((await plans.sweep()).asked).toBe(0);
    // Only the one who shared has a check-in.
    await d.a.post(`/date-plans/${plan.id}/check-in`, { safe: true }).expect(404);
  });

  it('a block before the start removes the plan; a block during it keeps the check-in', async () => {
    const { t, d, a, convId } = await setup();
    const early = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${early.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${early.id}/share`, { friendId: a.id }).expect(201);
    await startedAgo(early.id, 1);

    // Dayo blocks Tolu while they're out: the plan stops, Tolu's check-in doesn't.
    await ctx.prisma.$transaction((tx) => ctx.app.get(ConversationsService).blockPerson(tx, d.id, t.id));
    const row = await ctx.prisma.datePlan.findUniqueOrThrow({ where: { id: early.id } });
    expect(row.status).toBe('CANCELLED');
    await startedAgo(early.id, 3.2);
    expect((await plans.sweep()).asked).toBe(1);
    expect((await t.a.get('/date-plans/home').expect(200)).body.checkIns).toHaveLength(1);
    // Ada keeps the details until Tolu is home.
    expect((await a.a.get('/date-plans/home').expect(200)).body.watching[0].step).toBe('OUT');
  });

  it('a plan cancelled before it starts is gone at once', async () => {
    const { t, d, a, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    await d.a.post(`/date-plans/${plan.id}/cancel`).expect(204);
    await plans.sweep();
    expect(await ctx.prisma.datePlan.count()).toBe(0);
    expect(await ctx.prisma.datePlanShare.count()).toBe(0);
    expect((await a.a.get('/date-plans/home').expect(200)).body.watching).toHaveLength(0);
  });

  it('a friend without the app is told by email, discreetly', async () => {
    const { t, d, convId } = await setup();
    const cookie = await signInByEmail(ctx, 'kemi.safe@example.com');
    await ctx.http().patch('/api/v1/auth/me').set(H).set('Cookie', cookie).send({ preferredName: 'Kemi' }).expect(200);
    const k = { a: api(ctx, cookie), id: (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: 'Kemi' } })).id, cookie };
    await befriend(t, k);
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Nok by Alara, VI' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    ctx.email.clear();
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: k.id }).expect(201);
    const mail = ctx.email.latestFor('kemi.safe@example.com');
    expect(mail?.subject).toBe('Tolu shared plans with you');
    expect(mail?.text).toContain('112');
    // What an inbox shows (and the rest of the text, links aside) names neither the date nor the place.
    expect(`${mail?.subject} ${mail?.text.replace(/https?:\/\/\S+/g, '')}`).not.toMatch(/Dayo|Nok|\bdate\b/i);
  });

  it('everything is deleted 7 days after the plan ends', async () => {
    const { t, d, a, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(30), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    await t.a.post(`/date-plans/${plan.id}/check-in`, { safe: true }).expect(201);
    await startedAgo(plan.id, 25);
    await plans.sweep();
    expect((await ctx.prisma.datePlan.findUniqueOrThrow({ where: { id: plan.id } })).status).toBe('ENDED');
    await ctx.prisma.datePlan.update({ where: { id: plan.id }, data: { endedAt: new Date(Date.now() - 8 * 24 * HOUR) } });
    await plans.sweep();
    expect(await ctx.prisma.datePlan.count()).toBe(0);
  });

  it('location goes to the safety friend only, inside its window, and is deleted when home safe', async () => {
    const { t, d, a, s, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(5), place: 'Nok by Alara, VI' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    const point = { lat: 6.4281, lng: 3.4219, accuracy: 25 };
    // Not before sharing with a friend, and not more than 2 hours before the start.
    await t.a.post(`/date-plans/${plan.id}/location`, point).expect(404);
    const shared = (await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201)).body;
    expect(shared.location).toEqual({ canShare: false, sharedAt: null });
    await t.a.post(`/date-plans/${plan.id}/location`, point).expect(409);

    // An hour before: open.
    await ctx.prisma.datePlan.update({ where: { id: plan.id }, data: { startsAt: new Date(Date.now() + HOUR) } });
    await t.a.post(`/date-plans/${plan.id}/location`, { lat: 200, lng: 3 }).expect(400);
    const on = (await t.a.post(`/date-plans/${plan.id}/location`, point).expect(201)).body;
    expect(on.location.canShare).toBe(true);
    expect(on.location.sharedAt).toEqual(expect.any(String));
    const row = await ctx.prisma.datePlanShare.findFirstOrThrow({ where: { planId: plan.id } });
    expect(row.locationEncrypted).not.toContain('6.42');

    // Ada sees it; Dayo (the date) and Segun never do.
    const share = row.id;
    const watched = (await a.a.get(`/date-plans/watching/${share}`).expect(200)).body;
    expect(watched.location).toMatchObject({ lat: 6.4281, lng: 3.4219, accuracy: 25 });
    await d.a.get(`/date-plans/watching/${share}`).expect(404);
    await s.a.get(`/date-plans/watching/${share}`).expect(404);
    const datesView = (await d.a.get(`/conversations/${convId}/date-plans`).expect(200)).body[0];
    expect(JSON.stringify(datesView)).not.toContain('6.4281');
    // Dayo can't send a location for Tolu's share.
    await d.a.post(`/date-plans/${plan.id}/location`, point).expect(404);

    // Home safe: the point is deleted at once and can't be sent again.
    await t.a.post(`/date-plans/${plan.id}/check-in`, { safe: true }).expect(201);
    const after = await ctx.prisma.datePlanShare.findFirstOrThrow({ where: { planId: plan.id } });
    expect(after.locationEncrypted).toBeNull();
    expect(after.locationAt).toBeNull();
    await t.a.post(`/date-plans/${plan.id}/location`, point).expect(409);
  });

  it('Stop deletes the location, and the sweep clears it once the plan is over', async () => {
    const { t, d, a, convId } = await setup();
    const plan = (await t.a.post(`/conversations/${convId}/date-plans`, { startsAt: inHours(1), place: 'Terra Kulture' }).expect(201)).body;
    await d.a.post(`/date-plans/${plan.id}/confirm`).expect(201);
    await t.a.post(`/date-plans/${plan.id}/share`, { friendId: a.id }).expect(201);
    const point = { lat: 6.45, lng: 3.39 };
    await t.a.post(`/date-plans/${plan.id}/location`, point).expect(201);
    await t.a.del(`/date-plans/${plan.id}/location`).expect(204);
    expect((await ctx.prisma.datePlanShare.findFirstOrThrow({ where: { planId: plan.id } })).locationEncrypted).toBeNull();

    await t.a.post(`/date-plans/${plan.id}/location`, point).expect(201);
    await startedAgo(plan.id, 25);
    await plans.sweep();
    const row = await ctx.prisma.datePlanShare.findFirst({ where: { planId: plan.id } });
    expect(row?.locationEncrypted ?? null).toBeNull();
  });
});
