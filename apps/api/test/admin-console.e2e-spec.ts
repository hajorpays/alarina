import { totpCode, totpStep } from '../src/auth/totp';
import { CryptoService } from '../src/crypto/crypto.service';
import { api, createTestApp, onboard, resetDb, signInByEmail, signInNamed, type TestContext } from './helpers';

// All people, numbers and addresses are fictional.
type Api = ReturnType<typeof api>;
interface Ready {
  a: Api;
  id: string;
  cookie: string;
}
const DAY = 86_400_000;
const STAFF_ROLES = ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'VERIFICATION_REVIEWER', 'SAFETY_REVIEWER', 'SUPPORT_AGENT', 'ANALYST'] as const;
type StaffRole = (typeof STAFF_ROLES)[number];
const MEMBER_EMAIL = 'adaeze.console@example.com';

/** Every key anywhere in a JSON value. */
function keysOf(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysOf(x, out);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysOf(x, out);
    }
  }
  return out;
}

describe('Admin dashboard API (ADR 0062)', () => {
  let ctx: TestContext;
  let crypto: CryptoService;
  jest.setTimeout(180_000);

  beforeAll(async () => {
    ctx = await createTestApp();
    crypto = ctx.app.get(CryptoService);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
  });

  let phoneN = 0;
  async function staff(role: StaffRole, name = `Staff ${role.charAt(0)}${role.slice(1).toLowerCase().replace(/_/g, '')}`): Promise<Ready> {
    phoneN++;
    const n = String(phoneN).padStart(2, '0');
    const cookie = await signInNamed(ctx, `0803 777 01${n}`, `+234803777 01${n}`.replace(' ', ''), name);
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: name } })).id;
    await ctx.prisma.userRole.create({ data: { userId: id, role } });
    return { a: api(ctx, cookie), id, cookie };
  }
  async function memberByEmail(email: string, name: string): Promise<Ready> {
    const cookie = await signInByEmail(ctx, email);
    const a = api(ctx, cookie);
    await a.patch('/auth/me', { preferredName: name }).expect(200);
    const id = (await a.get('/auth/me').expect(200)).body.id as string;
    return { a, id, cookie };
  }
  /** A bare account made straight in the database (someone who isn't the subject of the test). */
  async function bareUser(name: string, extra: object = {}) {
    return ctx.prisma.user.create({
      data: { preferredName: name, emailHash: crypto.lookupHash(`${name.toLowerCase().replace(/\W/g, '')}@example.com`), ...extra },
    });
  }

  describe('member search', () => {
    it('finds by whole email or id prefix only, never by name, and returns a minimal row', async () => {
      const ops = await staff('SUPPORT_AGENT');
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze Okafor');
      await onboard(ctx, m.cookie);

      const byEmail = (await ops.a.get(`/admin/users?q=${encodeURIComponent('  Adaeze.Console@Example.com ')}`).expect(200)).body;
      expect(byEmail.items).toHaveLength(1);
      const row = byEmail.items[0];
      expect(row).toEqual({
        id: m.id,
        firstName: 'Adaeze',
        emailMasked: expect.stringContaining('@example.com'),
        status: 'ACTIVE',
        createdAt: expect.any(String),
        roles: ['MATCHMAKER'],
        verificationStatus: 'NOT_STARTED',
        matchmakingStatus: 'SETTING_UP',
      });
      expect(row.emailMasked).not.toBe(MEMBER_EMAIL);
      expect(byEmail.nextCursor).toBeNull();

      // Id prefix (8+ characters).
      const byId = (await ops.a.get(`/admin/users?q=${m.id.slice(0, 8)}`).expect(200)).body;
      expect(byId.items.map((i: { id: string }) => i.id)).toEqual([m.id]);

      // No fuzzy name search, no short prefixes, no listing everyone.
      expect((await ops.a.get('/admin/users?q=Adaeze').expect(400)).body.code).toBe('SEARCH_NOT_ALLOWED');
      expect((await ops.a.get('/admin/users?q=adaeze.console').expect(400)).body.code).toBe('SEARCH_NOT_ALLOWED');
      expect((await ops.a.get(`/admin/users?q=${m.id.slice(0, 4)}`).expect(400)).body.code).toBe('SEARCH_NOT_ALLOWED');
      expect((await ops.a.get('/admin/users').expect(400)).body.code).toBe('QUERY_REQUIRED');
      expect((await ops.a.get('/admin/users?role=PARTICIPANT').expect(400)).body.code).toBe('QUERY_REQUIRED');
      // A partial email is not a search either.
      expect((await ops.a.get('/admin/users?q=adaeze.console%40example').expect(400)).body.code).toBe('VALIDATION_FAILED');
      // An unknown address finds nothing.
      expect((await ops.a.get('/admin/users?q=nobody.here%40example.com').expect(200)).body.items).toEqual([]);

      // Staff can be listed by role, with cursor pagination.
      await staff('ANALYST', 'Analyst One');
      await staff('ANALYST', 'Analyst Two');
      await staff('ANALYST', 'Analyst Three');
      const p1 = (await ops.a.get('/admin/users?role=ANALYST&limit=2').expect(200)).body;
      expect(p1.items).toHaveLength(2);
      expect(p1.nextCursor).toBe(p1.items[1].id);
      const p2 = (await ops.a.get(`/admin/users?role=ANALYST&limit=2&cursor=${p1.nextCursor}`).expect(200)).body;
      expect(p2.items).toHaveLength(1);
      expect(p2.nextCursor).toBeNull();
      expect(new Set([...p1.items, ...p2.items].map((i: { firstName: string }) => i.firstName))).toEqual(new Set(['Analyst']));

      // Status filter.
      expect((await ops.a.get(`/admin/users?q=${encodeURIComponent(MEMBER_EMAIL)}&status=SUSPENDED`).expect(200)).body.items).toEqual([]);

      // Every search is audited, and the email itself is never stored.
      const logs = await ctx.prisma.auditLog.findMany({ where: { action: 'admin.members_searched', actorUserId: ops.id }, orderBy: { id: 'asc' } });
      expect(logs.length).toBeGreaterThanOrEqual(5);
      expect(logs[0]!.metadata).toMatchObject({ queryType: 'email', results: 1, resultIds: [m.id] });
      expect(logs[1]!.metadata).toMatchObject({ queryType: 'id_prefix', results: 1 });
      for (const l of logs) expect(JSON.stringify(l.metadata).toLowerCase()).not.toContain('adaeze.console');
    });

    it('labels guests, set-up profiles and recommender-only accounts', async () => {
      const ops = await staff('OPERATIONS_ADMIN');
      const guest = await bareUser('Guesty', { guestAt: new Date() });
      const hosted = await bareUser('Hosted', { hostedAt: new Date() });
      const married = await bareUser('Married', { relationshipStatus: 'MARRIED' });
      const find = async (id: string): Promise<unknown> => ((await ops.a.get(`/admin/users?q=${id.slice(0, 13)}`).expect(200)).body as { items: unknown[] }).items[0];
      expect(await find(guest.id)).toMatchObject({ status: 'GUEST', emailMasked: null });
      expect(await find(hosted.id)).toMatchObject({ status: 'HOSTED' });
      expect(await find(married.id)).toMatchObject({ status: 'ACTIVE', matchmakingStatus: 'RECOMMENDER_ONLY' });
    });
  });

  describe('member detail', () => {
    it('gives an account summary with counts only, never private content, and audits the view', async () => {
      const support = await staff('SUPPORT_AGENT');
      const safety = await staff('SAFETY_REVIEWER');
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze Okafor');
      await onboard(ctx, m.cookie); // genotype, preferences, intention
      const other = await bareUser('Reporter');
      await ctx.prisma.report.create({
        data: { reporterId: other.id, reportedUserId: m.id, category: 'HARASSMENT', retainUntil: new Date(Date.now() + 90 * DAY), detailsEncrypted: crypto.encrypt('secret details') },
      });
      await ctx.prisma.block.create({ data: { blockerId: other.id, blockedId: m.id } });
      await ctx.prisma.helpRequest.create({ data: { userId: m.id, topic: 'OTHER' } });

      const d = (await support.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(d).toMatchObject({
        id: m.id,
        firstName: 'Adaeze',
        status: 'ACTIVE',
        signInMethods: ['EMAIL'],
        verification: { status: 'NOT_STARTED', provider: null, hasProviderReference: false },
        counts: {
          reportsMade: 0,
          reportsAgainst: null, // support never sees who is reportedâ€¦
          blocksMade: 0,
          blockedBy: null,
          activeSessions: 1,
          friends: 0,
          circlesCoordinated: 0,
          circlesJoined: 0,
          openHelpRequests: 1,
        },
        suspension: { suspended: false, matchingRestricted: null, history: [] },
      });
      expect(d.lastActiveDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(d.consents.length).toBeGreaterThan(0);
      expect(d.consents[0]).toEqual({
        type: expect.any(String),
        status: 'GRANTED',
        policyVersion: expect.any(String),
        grantedAt: expect.any(String),
        withdrawnAt: null,
      });

      // â€¦safety reviewers see counts, never who.
      const s = (await safety.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(s.counts).toMatchObject({ reportsAgainst: 1, blockedBy: 1 });
      expect(s.suspension.matchingRestricted).toBe(false);

      // Faith and genotype consents: never shown to support; other member-detail roles see them all.
      const SENSITIVE = ['SENSITIVE_DATA_FAITH', 'SENSITIVE_DATA_GENOTYPE'];
      await ctx.prisma.consentRecord.create({
        data: { userId: m.id, type: 'SENSITIVE_DATA_FAITH', status: 'GRANTED', policyVersion: 'test', source: 'WEB_ONBOARDING', grantedAt: new Date() },
      });
      const typesOf = (body: { consents: { type: string }[] }) => body.consents.map((c) => c.type);
      const supportAgain = (await support.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(typesOf(supportAgain).filter((t) => SENSITIVE.includes(t))).toEqual([]);
      const allTypes = (await ctx.prisma.consentRecord.findMany({ where: { userId: m.id } })).map((c) => c.type as string);
      const safetyAgain = (await safety.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(typesOf(safetyAgain).sort()).toEqual(allTypes.sort());
      expect(typesOf(safetyAgain)).toContain('SENSITIVE_DATA_FAITH');

      for (const body of [d, s]) {
        const keys = [...keysOf(body)];
        const banned = /message|photo|media|preference|genotype|faith|religio|note|bio|prompt|intention|reporter|details|evidence|gender|dob|birth|phone|^email$|seeking|conversation/i;
        expect(keys.filter((k) => banned.test(k))).toEqual([]);
        const text = JSON.stringify(body);
        expect(text).not.toContain(other.id);
        expect(text).not.toContain('secret details');
        expect(text).not.toContain(MEMBER_EMAIL);
      }

      const views = await ctx.prisma.auditLog.findMany({ where: { action: 'admin.member_viewed', targetId: m.id } });
      expect(views.map((v) => v.actorUserId).sort()).toEqual([support.id, support.id, safety.id, safety.id].sort()); // two looks each
      await support.a.get('/admin/users/6f1c2b9e-0000-4000-8000-000000000000').expect(404);
      await support.a.get('/admin/users/not-a-uuid').expect(400);
    });
  });

  describe('suspend and restore', () => {
    it('suspends at once (sessions ended, requests refused), restores, and audits both', async () => {
      const reviewer = await staff('SAFETY_REVIEWER');
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze');
      await m.a.get('/auth/me').expect(200);

      const res = (await reviewer.a.post(`/admin/users/${m.id}/suspend`, { reasonCode: 'HARASSMENT', note: 'Internal: see ticket 42' }).expect(200)).body;
      expect(res).toEqual({ userId: m.id, status: 'SUSPENDED', sessionsRevoked: 1 });
      await m.a.get('/auth/me').expect(401);
      expect(await ctx.prisma.session.count({ where: { userId: m.id, revokedAt: null } })).toBe(0);
      const incident = await ctx.prisma.safetyIncident.findFirstOrThrow({ where: { subjectUserId: m.id, action: 'SUSPENDED' } });
      expect(incident.noteEncrypted).not.toContain('ticket 42');
      expect((await reviewer.a.post(`/admin/users/${m.id}/suspend`, { reasonCode: 'HARASSMENT' }).expect(409)).body.code).toBe('ALREADY_SUSPENDED');

      const detail = (await reviewer.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(detail.status).toBe('SUSPENDED');
      expect(detail.suspension).toMatchObject({ suspended: true, history: [{ action: 'SUSPENDED', reasonCode: 'HARASSMENT' }] });

      expect((await reviewer.a.post(`/admin/users/${m.id}/restore`, {}).expect(200)).body).toEqual({ userId: m.id, status: 'ACTIVE', sessionsRevoked: 0 });
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: m.id } })).status).toBe('ACTIVE');
      expect((await reviewer.a.post(`/admin/users/${m.id}/restore`, {}).expect(409)).body.code).toBe('NOT_SUSPENDED');
      // The old session stays ended; the member signs in again.
      await m.a.get('/auth/me').expect(401);
      await api(ctx, await signInByEmail(ctx, MEMBER_EMAIL)).get('/auth/me').expect(200);

      const audit = await ctx.prisma.auditLog.findMany({ where: { targetId: m.id, action: { in: ['admin.member_suspended', 'admin.member_restored'] } }, orderBy: { id: 'asc' } });
      expect(audit.map((a) => a.action)).toEqual(['admin.member_suspended', 'admin.member_restored']);
      expect(audit[0]!.metadata).toMatchObject({ reasonCode: 'HARASSMENT', sessionsRevoked: 1 });
      expect(audit[1]!.metadata).toMatchObject({ reasonCode: 'APPEAL_UPHELD' });
      for (const a of audit) expect(JSON.stringify(a.metadata)).not.toContain('ticket');
    });

    it('refuses yourself, other staff unless super admin, bad reasons, and stale sessions', async () => {
      const ops = await staff('OPERATIONS_ADMIN');
      const colleague = await staff('ANALYST');
      const boss = await staff('SUPER_ADMIN');
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze');

      expect((await ops.a.post(`/admin/users/${ops.id}/suspend`, { reasonCode: 'FRAUD' }).expect(403)).body.code).toBe('SELF_ACTION');
      expect((await ops.a.post(`/admin/users/${colleague.id}/suspend`, { reasonCode: 'FRAUD' }).expect(403)).body.code).toBe('STAFF_TARGET');
      expect((await boss.a.post(`/admin/users/${boss.id}/restore`, {}).expect(403)).body.code).toBe('SELF_ACTION');
      // Only fixed reason codes; the note is capped.
      await ops.a.post(`/admin/users/${m.id}/suspend`, { reasonCode: 'BECAUSE' }).expect(400);
      await ops.a.post(`/admin/users/${m.id}/suspend`, { reasonCode: 'FRAUD', note: 'x'.repeat(501) }).expect(400);
      await ops.a.post(`/admin/users/${m.id}/restore`, { reasonCode: 'HARASSMENT' }).expect(400);
      await ops.a.post('/admin/users/6f1c2b9e-0000-4000-8000-000000000000/suspend', { reasonCode: 'FRAUD' }).expect(404);

      // A super admin may suspend staff.
      await boss.a.post(`/admin/users/${colleague.id}/suspend`, { reasonCode: 'IMPERSONATION' }).expect(200);
      await colleague.a.get('/admin/analytics/trends?metric=signups').expect(401);

      // Step-up: a session older than REAUTH_MINUTES must sign in again first.
      await ctx.prisma.session.updateMany({ where: { userId: ops.id }, data: { createdAt: new Date(Date.now() - 31 * 60_000) } });
      expect((await ops.a.post(`/admin/users/${m.id}/suspend`, { reasonCode: 'FRAUD' }).expect(403)).body.code).toBe('REAUTH_REQUIRED');
      expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: m.id } })).status).toBe('ACTIVE');
    });
  });

  describe('member list', () => {
    it('lets super admins page through and search members with full rows, leaving out staff and the review world, audited', async () => {
      const boss = await staff('SUPER_ADMIN');
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze Okafor');
      await onboard(ctx, m.cookie);
      const others = [await bareUser('Chidi Eze'), await bareUser('Bola Ade'), await bareUser('Funmi Lawal')];
      await bareUser('Demo Person', { reviewDemo: true });

      const first = (await boss.a.get('/admin/users/list?limit=2').expect(200)).body;
      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).toEqual(first.items[1].id);
      const rest = (await boss.a.get(`/admin/users/list?limit=50&cursor=${first.nextCursor}`).expect(200)).body;
      const all = [...first.items, ...rest.items] as { id: string; firstName: string | null }[];
      expect(all.map((r) => r.id).sort()).toEqual([m.id, ...others.map((o) => o.id)].sort());
      expect(all.map((r) => r.firstName)).toContain('Adaeze');
      expect(rest.nextCursor).toBeNull();
      // Super admins get full rows, including the whole email address.
      expect(all.find((r) => r.id === m.id)).toMatchObject({ email: MEMBER_EMAIL.toLowerCase(), roles: expect.any(Array) });

      // Super admins can search by any part of a name, or list everyone; other roles can't.
      const byName = (await boss.a.get('/admin/users?q=chid').expect(200)).body.items as { id: string }[];
      expect(byName.map((r) => r.id)).toEqual([others[0]!.id]);
      expect((await boss.a.get('/admin/users').expect(200)).body.items.length).toBeGreaterThanOrEqual(4);
      const support = await staff('SUPPORT_AGENT');
      expect((await support.a.get('/admin/users?q=chid').expect(400)).body.code).toBe('SEARCH_NOT_ALLOWED');
      expect((await support.a.get('/admin/users').expect(400)).body.code).toBe('QUERY_REQUIRED');
      const supportRow = (await support.a.get(`/admin/users?q=${MEMBER_EMAIL}`).expect(200)).body.items[0];
      expect(supportRow).not.toHaveProperty('email');

      // The profile section: super admins only, and never genotype, faith, photos or chats.
      const full = (await boss.a.get(`/admin/users/${m.id}`).expect(200)).body;
      expect(full.profile).toMatchObject({ fullName: 'Adaeze Okafor', email: MEMBER_EMAIL.toLowerCase(), age: expect.any(Number) });
      const profileKeys = [...keysOf(full.profile)];
      expect(profileKeys.filter((k) => /genotype|faith|religio|message|conversation|media|photoUrl|evidence/i.test(k))).toEqual([]);
      expect((await support.a.get(`/admin/users/${m.id}`).expect(200)).body.profile).toBeNull();

      // Photos: super admins only, each view audited.
      const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
      await ctx.prisma.profilePhoto.deleteMany({ where: { userId: m.id } });
      await ctx.prisma.profilePhoto.create({
        data: { userId: m.id, position: 0, dataEncrypted: crypto.encrypt(bytes.toString('base64')), width: 10, height: 10, sizeBytes: bytes.length },
      });
      expect((await boss.a.get(`/admin/users/${m.id}`).expect(200)).body.profile.photoPositions).toEqual([0]);
      const img = await boss.a.get(`/admin/users/${m.id}/photos/0`).expect(200);
      expect(img.headers['content-type']).toContain('image/jpeg');
      expect(Buffer.compare(img.body as Buffer, bytes)).toBe(0);
      await boss.a.get(`/admin/users/${m.id}/photos/5`).expect(404);
      expect((await support.a.get(`/admin/users/${m.id}/photos/0`).expect(403)).body.code).toBe('FORBIDDEN');
      expect(await ctx.prisma.auditLog.count({ where: { action: 'admin.member_photo_viewed', actorUserId: boss.id, targetId: m.id } })).toBe(1);

      const suspended = (await boss.a.get('/admin/users/list?status=SUSPENDED').expect(200)).body;
      expect(suspended.items).toEqual([]);

      const logs = await ctx.prisma.auditLog.findMany({ where: { action: 'admin.members_listed', actorUserId: boss.id } });
      expect(logs.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(logs.map((l) => l.metadata))).not.toContain(MEMBER_EMAIL);
    });
  });

  describe('roles', () => {
    it('every route refuses members and staff without the right role', async () => {
      const m = await memberByEmail(MEMBER_EMAIL, 'Adaeze');
      const target = await bareUser('Target');
      const circle = await ctx.prisma.circle.create({ data: { ownerId: target.id } });
      const byRole = {} as Record<StaffRole, Ready>;
      for (const r of STAFF_ROLES) byRole[r] = await staff(r);

      const routes: { method: 'get' | 'post'; path: string; body?: object; allowed: StaffRole[] }[] = [
        { method: 'get', path: `/admin/users?q=${target.id.slice(0, 8)}`, allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SUPPORT_AGENT', 'SAFETY_REVIEWER'] },
        { method: 'get', path: '/admin/users/list', allowed: ['SUPER_ADMIN'] },
        { method: 'get', path: `/admin/users/${target.id}`, allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SUPPORT_AGENT', 'SAFETY_REVIEWER'] },
        { method: 'post', path: `/admin/users/${target.id}/suspend`, body: { reasonCode: 'BECAUSE' }, allowed: ['SUPER_ADMIN', 'SAFETY_REVIEWER', 'OPERATIONS_ADMIN'] },
        { method: 'post', path: `/admin/users/${target.id}/restore`, body: { reasonCode: 'BECAUSE' }, allowed: ['SUPER_ADMIN', 'SAFETY_REVIEWER', 'OPERATIONS_ADMIN'] },
        { method: 'get', path: '/admin/circles', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SAFETY_REVIEWER'] },
        { method: 'get', path: `/admin/circles/${circle.id}`, allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SAFETY_REVIEWER'] },
        { method: 'get', path: '/admin/analytics/trends?metric=signups', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ANALYST'] },
        { method: 'get', path: '/admin/analytics/activity?metric=reports', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ANALYST'] },
        { method: 'get', path: '/admin/invitations', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
        { method: 'get', path: '/admin/friend-setups', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
        { method: 'get', path: '/admin/passes', allowed: ['SUPER_ADMIN', 'OPERATIONS_ADMIN'] },
      ];
      const call = (a: Api, r: (typeof routes)[number]) => (r.method === 'get' ? a.get(r.path) : a.post(r.path, r.body));
      for (const r of routes) {
        const asMember = await call(m.a, r);
        expect([r.path, asMember.status, asMember.body.code]).toEqual([r.path, 403, 'FORBIDDEN']);
        for (const role of STAFF_ROLES) {
          const res = await call(byRole[role].a, r);
          if (r.allowed.includes(role)) {
            // Allowed roles get past the role check (an invalid body still stops at validation).
            expect([r.path, role, res.status]).toEqual([r.path, role, r.method === 'post' ? 400 : 200]);
          } else {
            expect([r.path, role, res.status, res.body.code]).toEqual([r.path, role, 403, 'FORBIDDEN']);
          }
        }
      }
      // Nothing was audited for a refused request.
      expect(await ctx.prisma.auditLog.count({ where: { actorUserId: m.id, action: { startsWith: 'admin.' } } })).toBe(0);
    });
  });

  describe('circles overview', () => {
    it('lists counts and coordinator ids only; detail adds members for safety reviewers and is audited', async () => {
      const ops = await staff('OPERATIONS_ADMIN');
      const safety = await staff('SAFETY_REVIEWER');
      const [owner, a, b, c, visitor] = await Promise.all(['Coordinator Kemi', 'Ada', 'Bola', 'Chi', 'Visitor'].map((n) => bareUser(n)));
      const now = Date.now();
      const listed = await ctx.prisma.circle.create({ data: { ownerId: owner!.id, name: 'Lekki Friends', visibility: 'PUBLIC', createdAt: new Date(now - 3 * DAY) } });
      const open = await ctx.prisma.circle.create({ data: { ownerId: owner!.id, visibility: 'FRIENDS', createdAt: new Date(now - 2 * DAY) } });
      const forming = await ctx.prisma.circle.create({ data: { ownerId: owner!.id, createdAt: new Date(now - DAY) } });
      for (const u of [a!, b!]) await ctx.prisma.circleMember.create({ data: { circleId: listed.id, userId: u.id, status: 'ACTIVE', joinedAt: new Date() } });
      for (const u of [a!, c!]) await ctx.prisma.circleMember.create({ data: { circleId: open.id, userId: u.id, status: 'ACTIVE', joinedAt: new Date() } });
      await ctx.prisma.circleMember.create({ data: { circleId: forming.id, userId: b!.id, status: 'ACTIVE', joinedAt: new Date() } });
      await ctx.prisma.circleMember.create({ data: { circleId: listed.id, userId: c!.id, status: 'REQUESTED' } });
      await ctx.prisma.circleMember.create({ data: { circleId: listed.id, userId: visitor!.id, status: 'REQUESTED', quietDecline: true } });
      await ctx.prisma.circlePass.create({ data: { circleId: listed.id, seekerId: visitor!.id, expiresAt: new Date(now + DAY), visitor: true } });
      await ctx.prisma.circlePass.create({ data: { circleId: listed.id, seekerId: c!.id, expiresAt: new Date(now - DAY) } });
      await ctx.prisma.sisterCircle.create({ data: { fromCircleId: listed.id, toCircleId: open.id, status: 'ACTIVE', expiresAt: new Date(now + 5 * DAY), startedAt: new Date() } });

      const all = (await ops.a.get('/admin/circles').expect(200)).body;
      expect(all.items.map((r: { id: string }) => r.id)).toEqual([forming.id, open.id, listed.id]);
      expect(all.items[2]).toEqual({
        id: listed.id,
        name: 'Lekki Friends',
        state: 'LISTED',
        createdAt: listed.createdAt.toISOString(),
        memberCount: 2,
        coordinatorId: owner!.id,
        coordinatorName: null, // names are for super admins
        sisterCircleActive: true,
        openJoinRequests: 1, // a quiet "Not now" isn't open
        activePasses: 1,
      });
      expect(all.items[1]).toMatchObject({ state: 'OPEN', name: null, sisterCircleActive: true });
      expect(all.items[0]).toMatchObject({ state: 'FORMING', memberCount: 1, sisterCircleActive: false });
      expect(JSON.stringify(all)).not.toContain('Coordinator Kemi');

      expect((await ops.a.get('/admin/circles?state=OPEN').expect(200)).body.items.map((r: { id: string }) => r.id)).toEqual([open.id]);
      expect((await ops.a.get('/admin/circles?state=LISTED').expect(200)).body.items.map((r: { id: string }) => r.id)).toEqual([listed.id]);
      const p1 = (await ops.a.get('/admin/circles?limit=2').expect(200)).body;
      expect(p1.nextCursor).toBe(open.id);
      expect((await ops.a.get(`/admin/circles?limit=2&cursor=${p1.nextCursor}`).expect(200)).body).toEqual({ items: [expect.objectContaining({ id: listed.id })], nextCursor: null });
      await ops.a.get('/admin/circles?state=CLOSED').expect(400);

      const opsDetail = (await ops.a.get(`/admin/circles/${listed.id}`).expect(200)).body;
      expect(opsDetail).toMatchObject({ coordinatorFirstName: 'Coordinator', visibility: 'PUBLIC', members: null });
      const safetyDetail = (await safety.a.get(`/admin/circles/${listed.id}`).expect(200)).body;
      expect(safetyDetail.members.map((x: { userId: string }) => x.userId).sort()).toEqual([a!.id, b!.id].sort());
      expect(Object.keys(safetyDetail.members[0]).sort()).toEqual(['joinedAt', 'name', 'userId']);
      expect(safetyDetail.members.every((x: { name: string | null }) => x.name === null)).toBe(true);
      expect(safetyDetail.coordinatorName).toBeNull();

      // Super admins can open every account, so they read names instead of ids.
      const boss = await staff('SUPER_ADMIN');
      const named = (await boss.a.get('/admin/circles').expect(200)).body;
      expect(named.items.every((x: { coordinatorName: string }) => x.coordinatorName === 'Coordinator Kemi')).toBe(true);
      const bossDetail = (await boss.a.get(`/admin/circles/${listed.id}`).expect(200)).body;
      expect(bossDetail.members.map((x: { name: string }) => x.name).sort()).toEqual(['Ada', 'Bola']);
      expect(JSON.stringify(bossDetail)).not.toContain('Visitor'); // never who holds a pass
      await ops.a.get('/admin/circles/6f1c2b9e-0000-4000-8000-000000000000').expect(404);

      const audit = await ctx.prisma.auditLog.findMany({ where: { action: 'admin.circle_viewed', targetId: listed.id } });
      expect(audit.map((x) => [x.actorUserId, x.metadata])).toEqual(
        expect.arrayContaining([
          [ops.id, { membersListed: false }],
          [safety.id, { membersListed: true }],
          [boss.id, { membersListed: true, named: true }],
        ]),
      );
    });
  });

  describe('operations lists', () => {
    it('shows invitations, friend set-ups and passes without anyoneâ€™s identity', async () => {
      const ops = await staff('OPERATIONS_ADMIN');
      const [owner, friend] = await Promise.all([bareUser('Owner'), bareUser('Friend')]);
      const now = Date.now();
      const nominee = 'tolu.nominee@example.com';
      for (const status of ['PENDING', 'PENDING', 'ACCEPTED'] as const) {
        const n = await ctx.prisma.nomination.create({
          data: { nominatorId: owner.id, contactHash: crypto.lookupHash(nominee), contactEncrypted: crypto.encrypt(nominee), nomineeNameEncrypted: crypto.encrypt('Tolu'), relationship: 'FRIEND' },
        });
        await ctx.prisma.invitation.create({ data: { nominationId: n.id, channel: 'EMAIL', status, expiresAt: new Date(now + 7 * DAY), respondedAt: status === 'ACCEPTED' ? new Date() : null, closedAt: status === 'ACCEPTED' ? new Date() : null } });
      }
      const inv = (await ops.a.get('/admin/invitations?limit=2').expect(200)).body;
      expect(inv.statusCounts).toEqual({ PENDING: 2, ACCEPTED: 1, DECLINED: 0, EXPIRED: 0, WITHDRAWN: 0 });
      expect(inv.items).toHaveLength(2);
      expect(Object.keys(inv.items[0]).sort()).toEqual(['channel', 'createdAt', 'expiresAt', 'id', 'status']);
      expect(inv.nextCursor).toBe(inv.items[1].id);
      expect((await ops.a.get(`/admin/invitations?cursor=${inv.nextCursor}`).expect(200)).body.items).toHaveLength(1);
      expect(JSON.stringify(inv)).not.toMatch(/tolu/i);

      const circle = await ctx.prisma.circle.create({ data: { ownerId: owner.id } });
      const draft = (extra: object) =>
        ctx.prisma.profileDraft.create({ data: { coordinatorId: owner.id, circleId: circle.id, photoEncrypted: crypto.encrypt('jpeg'), photoWidth: 10, photoHeight: 10, ...extra } });
      await draft({});
      await draft({ shownAt: new Date(), expiresAt: new Date(now + 20 * DAY) });
      await draft({ shownAt: new Date(now - 40 * DAY), expiresAt: new Date(now - 10 * DAY) });
      await draft({ closedAt: new Date() });
      const setups = (await ops.a.get('/admin/friend-setups').expect(200)).body;
      expect(setups.items.map((s: { state: string }) => s.state).sort()).toEqual(['CLOSED', 'DRAFT', 'EXPIRED', 'SHOWN']);
      expect(Object.keys(setups.items[0]).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'state']);

      await ctx.prisma.circlePass.create({ data: { circleId: circle.id, seekerId: friend.id, expiresAt: new Date(now + DAY) } });
      await ctx.prisma.circlePass.create({ data: { circleId: circle.id, seekerId: friend.id, expiresAt: new Date(now - DAY) } });
      await ctx.prisma.circlePass.create({ data: { circleId: circle.id, seekerId: friend.id, expiresAt: new Date(now + DAY), revokedAt: new Date() } });
      const passes = (await ops.a.get('/admin/passes').expect(200)).body;
      expect(passes.items.map((p: { state: string }) => p.state).sort()).toEqual(['ACTIVE', 'EXPIRED', 'REVOKED']);
      expect(Object.keys(passes.items[0]).sort()).toEqual(['circleId', 'circleName', 'endsAt', 'id', 'startsAt', 'state']);
      expect(JSON.stringify(passes)).not.toContain(friend.id);
      expect((await ops.a.get('/admin/passes?state=ACTIVE').expect(200)).body.items).toHaveLength(1);

      for (const action of ['admin.invitations_viewed', 'admin.friend_setups_viewed', 'admin.passes_viewed']) {
        expect(await ctx.prisma.auditLog.count({ where: { action, actorUserId: ops.id } })).toBeGreaterThan(0);
      }
    });
  });

  describe('trends and activity', () => {
    it('buckets by UTC day or week and suppresses small buckets like the pilot report', async () => {
      const analyst = await staff('ANALYST');
      const owner = await bareUser('Owner');
      const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
      const at = async (daysAgo: number, count: number) => {
        for (let i = 0; i < count; i++) {
          const n = await ctx.prisma.nomination.create({ data: { nominatorId: owner.id, contactHash: crypto.lookupHash(`x${daysAgo}-${i}@example.com`), relationship: 'FRIEND' } });
          await ctx.prisma.invitation.create({ data: { nominationId: n.id, channel: 'LINK', expiresAt: new Date(today + DAY), createdAt: new Date(today - daysAgo * DAY + 3_600_000) } });
        }
      };
      await at(7, 9);
      await at(5, 2);
      await at(3, 6);

      const t = (await analyst.a.get('/admin/analytics/trends?metric=invitations_sent&range=30d&bucket=day').expect(200)).body;
      expect(t).toMatchObject({ metric: 'invitations_sent', range: '30d', bucket: 'day', status: 'OK', minCellSize: 5 });
      expect(t.points).toHaveLength(30);
      const day = (n: number) => new Date(today - n * DAY).toISOString().slice(0, 10);
      const points = t.points as { bucketStart: string; value: number | null; suppressed: boolean }[];
      const point = (n: number) => points.find((p) => p.bucketStart === day(n));
      expect(point(7)).toEqual({ bucketStart: day(7), value: 9, suppressed: false });
      expect(point(5)).toEqual({ bucketStart: day(5), value: null, suppressed: true });
      // Exactly one small bucket, so the next smallest is hidden too (complementary suppression).
      expect(point(3)).toEqual({ bucketStart: day(3), value: null, suppressed: true });
      // A real zero is a zero, not hidden.
      expect(point(1)).toEqual({ bucketStart: day(1), value: 0, suppressed: false });
      expect(t.firstRecordDay).toBe(day(7));
      expect(t.points[t.points.length - 1].bucketStart).toBe(day(0));

      // A super admin can open every account, so nothing is hidden from them.
      const boss = await staff('SUPER_ADMIN');
      const full = (await boss.a.get('/admin/analytics/trends?metric=invitations_sent&range=30d&bucket=day').expect(200)).body;
      expect(full.minCellSize).toBe(1);
      expect(full.points.reduce((n: number, p: { value: number }) => n + p.value, 0)).toBe(17);
      expect(full.points.some((p: { suppressed: boolean }) => p.suppressed)).toBe(false);
      const all = (await boss.a.get('/admin/analytics').expect(200)).body;
      expect(all.participation.byAgeBand.suppressed).toBe(false);

      const w = (await analyst.a.get('/admin/analytics/trends?metric=invitations_sent&range=90d&bucket=week').expect(200)).body;
      for (const p of w.points) expect(new Date(`${p.bucketStart}T00:00:00Z`).getUTCDay()).toBe(1); // Mondays
      expect(w.points.reduce((n: number, p: { value: number | null }) => n + (p.value ?? 0), 0)).toBeLessThanOrEqual(17);

      const none = (await analyst.a.get('/admin/analytics/trends?metric=reports_opened&range=7d').expect(200)).body;
      expect(none).toMatchObject({ status: 'NO_DATA', firstRecordDay: null });
      expect(none.points.every((p: { value: number }) => p.value === 0)).toBe(true);

      await analyst.a.get('/admin/analytics/trends?metric=messages').expect(400);
      await analyst.a.get('/admin/analytics/trends?metric=signups&range=1y').expect(400);
      expect(await ctx.prisma.auditLog.count({ where: { action: 'analytics.trends_viewed', actorUserId: analyst.id } })).toBe(3);
    });

    it('lists for super admins exactly the people the sign-ups number counts', async () => {
      const boss = await staff('SUPER_ADMIN');
      const ops = await staff('OPERATIONS_ADMIN');
      await bareUser('Ada');
      await bareUser('Bola', { createdAt: new Date(Date.now() - 20 * DAY) });
      await bareUser('Early', { createdAt: new Date(Date.now() - 60 * DAY) });
      await bareUser('Guesty', { guestAt: new Date() });
      await bareUser('Hosted', { hostedAt: new Date() });
      await bareUser('Demo', { reviewDemo: true });

      const t = (await boss.a.get('/admin/analytics/trends?metric=signups&range=30d').expect(200)).body;
      const path = `/admin/users/list?signedUpFrom=${encodeURIComponent(t.from)}`;
      const people = (await boss.a.get(path).expect(200)).body.items;
      expect(people.map((p: { firstName: string }) => p.firstName)).toEqual(['Ada', 'Bola']);
      expect(t.points.reduce((n: number, p: { value: number }) => n + p.value, 0)).toBe(people.length);
      await ops.a.get(path).expect(403);
      await boss.a.get('/admin/users/list?signedUpFrom=yesterday').expect(400);
    });

    it('gives a weekday Ã— hour grid in Lagos time with each small cell suppressed', async () => {
      const analyst = await staff('ANALYST');
      const [reporter, reported] = await Promise.all([bareUser('Reporter'), bareUser('Reported')]);
      const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
      const base = today - 10 * DAY; // 10 days ago, 00:00 UTC = 01:00 Lagos
      const report = (t: number) =>
        ctx.prisma.report.create({ data: { reporterId: reporter.id, reportedUserId: reported.id, category: 'HARASSMENT', retainUntil: new Date(t + 90 * DAY), createdAt: new Date(t) } });
      for (let i = 0; i < 7; i++) await report(base + 9 * 3_600_000); // 10:00 Lagos
      for (let i = 0; i < 5; i++) await report(base + 14 * 3_600_000); // 15:00 Lagos
      await report(base + 20 * 3_600_000); // 21:00 Lagos

      const h = (await analyst.a.get('/admin/analytics/activity?metric=reports&range=30d').expect(200)).body;
      expect(h).toMatchObject({ metric: 'reports', range: '30d', timeZone: 'Africa/Lagos', status: 'OK', suppressed: true });
      expect(h.cells).toHaveLength(7);
      for (const row of h.cells) expect(row).toHaveLength(24);
      const row = (new Date(base).getUTCDay() + 6) % 7; // Monday = 0
      expect(h.cells[row][10]).toBe(7);
      expect(h.cells[row][21]).toBeNull(); // 1 report: hidden
      expect(h.cells[row][15]).toBeNull(); // next smallest, hidden with it
      expect(h.cells[row][3]).toBe(0);
      const visible = h.cells.flat().filter((v: number | null) => v !== null).reduce((n: number, v: number) => n + v, 0);
      expect(visible).toBe(7);

      // Signups need a staff role too, and nothing names anyone.
      const s = (await analyst.a.get('/admin/analytics/activity?metric=signups').expect(200)).body;
      expect(keysOf(s)).toEqual(new Set(['metric', 'range', 'timeZone', 'from', 'to', 'status', 'minCellSize', 'cells', 'suppressed']));
      await analyst.a.get('/admin/analytics/activity?metric=messages').expect(400);
      expect(await ctx.prisma.auditLog.count({ where: { action: 'analytics.activity_viewed', actorUserId: analyst.id } })).toBe(2);
    });
  });
});

describe('Admin dashboard API needs the staff second factor (ADR 0050)', () => {
  let ctx: TestContext;
  jest.setTimeout(120_000);

  beforeAll(async () => {
    process.env.STAFF_2FA_REQUIRED = 'true';
    ctx = await createTestApp();
    await resetDb(ctx);
  });
  afterAll(async () => {
    delete process.env.STAFF_2FA_REQUIRED;
    await ctx.app.close();
  });

  it('refuses every new route until the session has passed the authenticator code', async () => {
    const cookie = await signInNamed(ctx, '0803 777 0299', '+2348037770299', 'Boss Admin');
    const id = (await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: 'Boss Admin' } })).id;
    await ctx.prisma.userRole.create({ data: { userId: id, role: 'SUPER_ADMIN' } });
    const a = api(ctx, cookie);
    const target = '6f1c2b9e-0000-4000-8000-000000000000';
    const gets = [
      `/admin/users?q=${target.slice(0, 8)}`,
      `/admin/users/${target}`,
      '/admin/circles',
      `/admin/circles/${target}`,
      '/admin/analytics/trends?metric=signups',
      '/admin/analytics/activity?metric=reports',
      '/admin/invitations',
      '/admin/friend-setups',
      '/admin/passes',
    ];
    for (const path of gets) expect([path, (await a.get(path)).body.code]).toEqual([path, 'STAFF_2FA_REQUIRED']);
    for (const path of [`/admin/users/${target}/suspend`, `/admin/users/${target}/restore`]) {
      expect([path, (await a.post(path, { reasonCode: 'FRAUD' })).body.code]).toEqual([path, 'STAFF_2FA_REQUIRED']);
    }
    const { secret } = (await a.post('/auth/staff-2fa/setup').expect(200)).body as { secret: string };
    await a.post('/auth/staff-2fa/verify', { code: totpCode(secret, totpStep()) }).expect(200);
    await a.get('/admin/circles').expect(200);
    await a.get('/admin/analytics/trends?metric=signups').expect(200);
  });
});
