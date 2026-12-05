import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  REALTIME_PATH,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@alarina/shared';
import { MatchingService } from '../src/matching/matching.service';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';
import { RealtimeService } from '../src/realtime/realtime.service';
import {
  api,
  createTestApp,
  H,
  onboard,
  resetDb,
  signIn,
  signInNamed,
  type TestContext,
} from './helpers';

// All people and numbers are fictional.
type Person = { phone: string; e164: string; name: string };
const p = (n: number, name: string): Person => ({
  phone: `0803 700 00${String(n).padStart(2, '0')}`,
  e164: `+23480370000${String(n).padStart(2, '0')}`,
  name,
});
const B = p(1, 'Bisola');
const D = p(2, 'Dayo');
const F = p(3, 'Femi'); // outsider
const R = p(4, 'Ronke'); // safety reviewer
const ORIGIN = 'http://localhost:3000';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
type Api = ReturnType<typeof api>;

describe('Real-time signals (ADR 0017)', () => {
  let ctx: TestContext;
  let engine: MatchingService;
  let url: string;
  const open: Client[] = [];

  beforeAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = 'WOMAN:MAN,MAN:WOMAN';
    ctx = await createTestApp();
    await ctx.app.listen(0);
    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    url = `http://localhost:${port}`;
    engine = ctx.app.get(MatchingService);
  });
  afterAll(async () => {
    process.env.MATCHING_ALLOWED_PAIRINGS = '';
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });
  afterEach(async () => {
    while (open.length) open.pop()!.disconnect();
    // Let the server finish its disconnect handlers (presence lookups) before the next reset.
    const server = ctx.app.get(RealtimeService).io!;
    for (let i = 0; i < 50 && (await server.fetchSockets()).length > 0; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    await new Promise((r) => setTimeout(r, 150));
  });

  const userId = async (who: Person) =>
    (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: who.name } })).id;

  async function participant(who: Person, gender: 'WOMAN' | 'MAN') {
    const cookie = await signInNamed(ctx, who.phone, who.e164, who.name);
    const a = api(ctx, cookie);
    await onboard(ctx, cookie);
    await a
      .patch('/participants/me/preferences', { partnerAreas: [], dealBreakers: [] })
      .expect(200);
    await a
      .patch('/participants/me/basics', {
        gender,
        seekingGender: gender === 'WOMAN' ? 'MAN' : 'WOMAN',
      })
      .expect(200);
    await a.post('/participants/me/activate').expect(200);
    await a.post('/verification/start', { consent: true }).expect(200);
    await a.post('/dev/verification/simulate', { outcome: 'MATCH' }).expect(200);
    await a.post('/matching/preferences', { action: 'OPT_IN' }).expect(200);
    return { cookie, a, id: await userId(who) };
  }

  /** B and D introduced, both agreed to messaging. */
  async function chatting() {
    const b = await participant(B, 'WOMAN');
    const d = await participant(D, 'MAN');
    expect((await engine.tick()).proposed).toBe(1);
    const [intro] = (await b.a.get('/introductions').expect(200)).body as { id: string }[];
    await b.a.get(`/introductions/${intro!.id}`).expect(200);
    await d.a.get(`/introductions/${intro!.id}`).expect(200);
    await b.a.post(`/introductions/${intro!.id}/approve`).expect(200);
    await d.a.post(`/introductions/${intro!.id}/approve`).expect(200);
    const [conv] = (await b.a.get('/conversations').expect(200)).body as { id: string }[];
    await b.a.post(`/conversations/${conv!.id}/agree`).expect(200);
    await d.a.post(`/conversations/${conv!.id}/agree`).expect(200);
    return { b, d, introId: intro!.id, convId: conv!.id };
  }

  async function ticket(a: Api): Promise<string> {
    return (await a.post('/realtime/ticket').expect(200)).body.ticket as string;
  }

  function raw(auth: object, origin: string = ORIGIN): Client {
    const s: Client = io(url, {
      path: REALTIME_PATH,
      auth,
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: { origin },
    });
    open.push(s);
    return s;
  }

  /** Connects, collecting every presence signal from the moment the socket exists. */
  async function connect(a: Api) {
    const s = raw({ ticket: await ticket(a) });
    const presence: { conversationId: string; online: boolean }[] = [];
    s.on('presence', (e) => presence.push(e));
    await new Promise<void>((resolve, reject) => {
      s.once('connect', () => resolve());
      s.once('connect_error', reject);
    });
    return { s, presence };
  }

  function next<E extends keyof ServerToClientEvents>(
    s: Client,
    event: E,
    timeout = 3000,
  ): Promise<Parameters<ServerToClientEvents[E]>[0]> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), timeout);
      s.once(event as 'presence', (e: unknown) => {
        clearTimeout(t);
        resolve(e as never);
      });
    });
  }

  async function none(s: Client, event: keyof ServerToClientEvents, ms = 600) {
    const got: unknown[] = [];
    const h = (e: unknown) => got.push(e);
    s.on(event as 'presence', h);
    await new Promise((r) => setTimeout(r, ms));
    s.off(event as 'presence', h);
    expect(got).toEqual([]);
  }

  const rejected = (s: Client) =>
    new Promise<string>((resolve, reject) => {
      s.once('connect', () => reject(new Error('should not connect')));
      s.once('connect_error', (e) => resolve(e.message));
    });

  // ─── Connection authentication ──────────────────────────────────────────

  describe('connecting', () => {
    it('needs a valid, unexpired, single-use ticket from a signed-in session', async () => {
      const b = await participant(B, 'WOMAN');
      await ctx.http().post('/api/v1/realtime/ticket').set(H).expect(401);
      await ctx.http().post('/api/v1/realtime/ticket').set('Cookie', b.cookie).expect(403); // CSRF
      expect(await rejected(raw({}))).toBe('unauthorized');
      expect(await rejected(raw({ ticket: 'v1.forged.ticket.value' }))).toBe('unauthorized');

      const t = await ticket(b.a);
      const first = raw({ ticket: t });
      await next(first, 'presence', 1500).catch(() => undefined);
      expect(first.connected).toBe(true);
      expect(await rejected(raw({ ticket: t }))).toBe('unauthorized'); // reused
      // The ticket never contains the session token or ids in readable form.
      expect(t).not.toContain(b.cookie.split('=')[1]!);
      expect(t).not.toContain(b.id);
    });

    it('rejects browsers from origins outside the allow-list', async () => {
      const b = await participant(B, 'WOMAN');
      const s = raw({ ticket: await ticket(b.a) }, 'https://evil.example');
      const msg = await rejected(s);
      expect(msg).not.toBe('');
    });

    it('accepts the native app, which sends the API’s own address as its origin', async () => {
      const b = await participant(B, 'WOMAN');
      const s = raw({ ticket: await ticket(b.a) }, url);
      await new Promise<void>((resolve, reject) => {
        s.once('connect', () => resolve());
        s.once('connect_error', (e) => reject(e));
      });
      expect(s.connected).toBe(true);
    });

    it('rejects a lookalike origin on another port', async () => {
      const b = await participant(B, 'WOMAN');
      const other = url.replace(/:(\d+)$/, (_m, p: string) => `:${Number(p) + 1}`);
      expect(await rejected(raw({ ticket: await ticket(b.a) }, other))).not.toBe('');
    });

    it('rejects a ticket whose session was signed out', async () => {
      const b = await participant(B, 'WOMAN');
      const t = await ticket(b.a);
      await b.a.post('/auth/logout').expect(204);
      expect(await rejected(raw({ ticket: t }))).toBe('unauthorized');
    });
  });

  // ─── Signals reach only the two members ─────────────────────────────────

  describe('messages and isolation', () => {
    it('signals a new message to both members and to nobody else', async () => {
      const { b, d, convId } = await chatting();
      const f = await participant(F, 'MAN');
      const ds = await connect(d.a);
      const fs = await connect(f.a);
      const got = next(ds.s, 'message:new');
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Hello' }).expect(201);
      expect(await got).toEqual({ conversationId: convId });
      await none(fs.s, 'message:new');
      expect(fs.presence).toEqual([]);
    });

    it('never carries message text', async () => {
      const { b, d, convId } = await chatting();
      const ds = await connect(d.a);
      const frames: unknown[] = [];
      ds.s.onAny((_e, payload) => frames.push(payload));
      await b.a.post(`/conversations/${convId}/messages`, { text: 'Secret words' }).expect(201);
      await new Promise((r) => setTimeout(r, 400));
      expect(JSON.stringify(frames)).not.toContain('Secret');
      expect(frames.length).toBeGreaterThan(0);
    });
  });

  // ─── Presence ───────────────────────────────────────────────────────────

  describe('presence', () => {
    it('is shared between the two people in an open conversation only', async () => {
      const { b, d, convId } = await chatting();
      const f = await participant(F, 'MAN');
      const fs = await connect(f.a);
      const ds = await connect(d.a);
      await new Promise((r) => setTimeout(r, 200));
      expect(ds.presence).toEqual([{ conversationId: convId, online: false }]);

      const online = next(ds.s, 'presence');
      const bs = await connect(b.a);
      expect(await online).toEqual({ conversationId: convId, online: true });
      await new Promise((r) => setTimeout(r, 200));
      expect(bs.presence).toEqual([{ conversationId: convId, online: true }]);

      const offline = next(ds.s, 'presence');
      bs.s.disconnect();
      expect(await offline).toEqual({ conversationId: convId, online: false });
      expect(fs.presence).toEqual([]);
    });

    it('a second device does not announce again; going offline waits for the last one', async () => {
      const { b, d, convId } = await chatting();
      const ds = await connect(d.a);
      await new Promise((r) => setTimeout(r, 200));
      ds.presence.length = 0;
      const b1 = await connect(b.a);
      const b2Cookie = await signIn(ctx, B.phone, B.e164);
      const b2 = await connect(api(ctx, b2Cookie));
      await new Promise((r) => setTimeout(r, 300));
      expect(ds.presence).toEqual([{ conversationId: convId, online: true }]);
      b1.s.disconnect();
      await new Promise((r) => setTimeout(r, 300));
      expect(ds.presence).toHaveLength(1);
      b2.s.disconnect();
      await new Promise((r) => setTimeout(r, 300));
      expect(ds.presence).toEqual([
        { conversationId: convId, online: true },
        { conversationId: convId, online: false },
      ]);
    });

    it('is not shared before an introduction is confirmed', async () => {
      const b = await participant(B, 'WOMAN');
      const d = await participant(D, 'MAN');
      await engine.tick();
      const ds = await connect(d.a);
      await connect(b.a);
      await new Promise((r) => setTimeout(r, 300));
      expect(ds.presence).toEqual([]);
    });
  });

  // ─── Typing ─────────────────────────────────────────────────────────────

  describe('typing', () => {
    it('relays to the other member only, and stays silent for outsiders', async () => {
      const { b, d, convId } = await chatting();
      const f = await participant(F, 'MAN');
      const bs = await connect(b.a);
      const ds = await connect(d.a);
      const fs = await connect(f.a);

      const got = next(ds.s, 'typing');
      bs.s.emit('typing', { conversationId: convId, typing: true });
      expect(await got).toEqual({ conversationId: convId, typing: true });
      await none(bs.s, 'typing', 300); // not echoed to the sender

      // An outsider naming the conversation reaches nobody and learns nothing.
      fs.s.emit('typing', { conversationId: convId, typing: true });
      fs.s.emit('typing', { conversationId: 'not-a-uuid', typing: true });
      await none(ds.s, 'typing');
      await none(bs.s, 'typing', 100);
    });

    it('is rate-limited, and needs MESSAGING consent', async () => {
      const { b, d, convId } = await chatting();
      const bs = await connect(b.a);
      const ds = await connect(d.a);
      const seen: unknown[] = [];
      ds.s.on('typing', (e) => seen.push(e));
      for (let i = 0; i < 5; i++) bs.s.emit('typing', { conversationId: convId, typing: true });
      await new Promise((r) => setTimeout(r, 500));
      expect(seen).toHaveLength(1);

      await b.a.post('/privacy/withdraw-consent', { type: 'MESSAGING' }).expect(200);
      await new Promise((r) => setTimeout(r, 1100));
      bs.s.emit('typing', { conversationId: convId, typing: true });
      await none(ds.s, 'typing');
    });
  });

  // ─── Lifecycle and disconnects ──────────────────────────────────────────

  describe('lifecycle', () => {
    it('a block closes presence and typing at once', async () => {
      const { b, d, convId, introId } = await chatting();
      const bs = await connect(b.a);
      const ds = await connect(d.a);
      const changed = next(bs.s, 'conversation:changed');
      const gone = new Promise<void>((resolve) =>
        bs.s.on('presence', (e) => !e.online && resolve()),
      );
      await d.a.post(`/introductions/${introId}/block`).expect(204);
      expect(await changed).toEqual({ conversationId: convId });
      await gone;
      ds.s.emit('typing', { conversationId: convId, typing: true });
      await none(bs.s, 'typing');
    });

    it('signing out disconnects that device only', async () => {
      const { b } = await chatting();
      const one = await connect(b.a);
      const twoCookie = await signIn(ctx, B.phone, B.e164);
      const two = await connect(api(ctx, twoCookie));
      const ended = next(one.s, 'session:ended');
      const closed = new Promise<void>((r) => one.s.once('disconnect', () => r()));
      await b.a.post('/auth/logout').expect(204);
      await ended;
      await closed;
      await new Promise((r) => setTimeout(r, 200));
      expect(two.s.connected).toBe(true);

      const allClosed = new Promise<void>((r) => two.s.once('disconnect', () => r()));
      await api(ctx, twoCookie).post('/auth/logout-all').expect(204);
      await allClosed;
    });

    it('suspension disconnects the person and updates the other side', async () => {
      const { b, d, introId, convId } = await chatting();
      await b.a.post('/reports', { introductionId: introId, category: 'HARASSMENT' }).expect(201);
      const rev = await signInNamed(ctx, R.phone, R.e164, R.name);
      await ctx.prisma.userRole.create({
        data: { userId: await userId(R), role: 'SAFETY_REVIEWER' },
      });
      const bs = await connect(b.a);
      const ds = await connect(d.a);
      const dGone = new Promise<void>((r) => ds.s.once('disconnect', () => r()));
      const bChanged = next(bs.s, 'conversation:changed');
      const reportId = (await ctx.prisma.report.findFirstOrThrow()).id;
      await api(ctx, rev)
        .post(`/admin/reports/${reportId}/resolve`, {
          action: 'SUSPENDED',
          reasonCode: 'HARASSMENT',
        })
        .expect(200);
      await dGone;
      expect(await bChanged).toEqual({ conversationId: convId });
    });

    it('account deletion disconnects every device', async () => {
      const { b, d, convId } = await chatting();
      const bs = await connect(b.a);
      const fresh = await signIn(ctx, D.phone, D.e164);
      const ds = await connect(d.a);
      const gone = new Promise<void>((r) => ds.s.once('disconnect', () => r()));
      const changed = next(bs.s, 'conversation:changed');
      await api(ctx, fresh)
        .post('/privacy/delete-account', { confirmation: DELETE_ACCOUNT_CONFIRMATION })
        .expect(204);
      await gone;
      expect(await changed).toEqual({ conversationId: convId });
    });

    it('the periodic recheck disconnects a session revoked by any other path', async () => {
      const b = await participant(B, 'WOMAN');
      const bs = await connect(b.a);
      await ctx.prisma.session.updateMany({
        where: { userId: b.id },
        data: { revokedAt: new Date(), revokedReason: 'test' },
      });
      const gone = new Promise<void>((r) => bs.s.once('disconnect', () => r()));
      await ctx.app.get(RealtimeGateway).recheckSessions();
      await gone;
    });
  });
});
