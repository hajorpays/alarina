import { createTestApp, H, resetDb, signIn, type TestContext } from './helpers';

const ADMIN = { phone: '0803 000 0901', e164: '+2348030000901' };
const MEMBER = { phone: '0803 000 0902', e164: '+2348030000902' };

describe('Platform security foundations', () => {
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

  it('serves liveness and readiness checks without authentication', async () => {
    await ctx.http().get('/api/v1/health').expect(200, { status: 'ok' });
    const ready = await ctx.http().get('/api/v1/health/ready').expect(200);
    expect(ready.body.checks.database).toBe('ok');
  });

  it('sets security headers and hides the framework', async () => {
    const res = await ctx.http().get('/api/v1/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('rejects state-changing requests without the client header (CSRF)', async () => {
    const res = await ctx.http().post('/api/v1/auth/otp/request').send({ phone: MEMBER.phone });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF_HEADER_MISSING');
  });

  it('refuses a state-changing request from a foreign or null Origin, even with the header', async () => {
    for (const origin of ['https://evil.example', 'null']) {
      const res = await ctx
        .http()
        .post('/api/v1/auth/otp/request')
        .set(H)
        .set('Origin', origin)
        .send({ phone: MEMBER.phone });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CSRF_HEADER_MISSING');
    }
    // Our own web origin still works.
    await ctx.http().post('/api/v1/auth/otp/request').set(H).set('Origin', 'http://localhost:3000').send({ email: 'origin-ok@example.ng' }).expect((r) => expect(r.status).not.toBe(403));
  });

  it('does not grant CORS to unknown origins', async () => {
    const res = await ctx
      .http()
      .options('/api/v1/auth/otp/request')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns generic errors for unknown routes without internals', async () => {
    const res = await ctx.http().get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(/stack|prisma|sql/i);
  });

  it('keeps audit logs append-only at the database level', async () => {
    await signIn(ctx, MEMBER.phone, MEMBER.e164);
    const before = await ctx.prisma.auditLog.count();
    expect(before).toBeGreaterThan(0);
    await expect(
      ctx.prisma.auditLog.updateMany({ data: { action: 'tampered' } }),
    ).rejects.toThrow();
    await expect(ctx.prisma.auditLog.deleteMany({})).rejects.toThrow();
    await expect(ctx.prisma.$executeRawUnsafe('TRUNCATE "audit_logs"')).rejects.toThrow();
    expect(await ctx.prisma.auditLog.count()).toBe(before);
  });

  it('never writes phone numbers or codes into audit metadata', async () => {
    await signIn(ctx, MEMBER.phone, MEMBER.e164);
    const rows = await ctx.prisma.auditLog.findMany();
    const dump = JSON.stringify(rows, (_k, v: unknown) =>
      typeof v === 'bigint' ? v.toString() : v,
    );
    expect(dump).not.toContain('8030000902');
  });

  describe('admin role management (RBAC)', () => {
    async function makeSuperAdmin(): Promise<{ cookie: string; id: string }> {
      const cookie = await signIn(ctx, ADMIN.phone, ADMIN.e164);
      const me = await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie);
      await ctx.prisma.userRole.create({ data: { userId: me.body.id, role: 'SUPER_ADMIN' } });
      return { cookie, id: me.body.id as string };
    }

    it('forbids non-admins from admin endpoints', async () => {
      const cookie = await signIn(ctx, MEMBER.phone, MEMBER.e164);
      const me = await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie);
      await ctx.http().get('/api/v1/admin/audit-logs').set('Cookie', cookie).expect(403);
      // A member cannot escalate their own privileges.
      await ctx
        .http()
        .post(`/api/v1/admin/users/${me.body.id}/roles`)
        .set(H)
        .set('Cookie', cookie)
        .send({ role: 'SUPER_ADMIN' })
        .expect(403);
    });

    it('forbids other admin roles from super-admin actions (least privilege)', async () => {
      const cookie = await signIn(ctx, MEMBER.phone, MEMBER.e164);
      const me = await ctx.http().get('/api/v1/auth/me').set('Cookie', cookie);
      await ctx.prisma.userRole.create({ data: { userId: me.body.id, role: 'SUPPORT_AGENT' } });
      await ctx.http().get('/api/v1/admin/audit-logs').set('Cookie', cookie).expect(403);
    });

    it('lets a super admin grant and revoke admin roles, with audit entries', async () => {
      const admin = await makeSuperAdmin();
      const memberCookie = await signIn(ctx, MEMBER.phone, MEMBER.e164);
      const member = await ctx.http().get('/api/v1/auth/me').set('Cookie', memberCookie);

      await ctx
        .http()
        .post(`/api/v1/admin/users/${member.body.id}/roles`)
        .set(H)
        .set('Cookie', admin.cookie)
        .send({ role: 'SAFETY_REVIEWER' })
        .expect(204);
      const after = await ctx.http().get('/api/v1/auth/me').set('Cookie', memberCookie);
      expect(after.body.roles).toContain('SAFETY_REVIEWER');

      await ctx
        .http()
        .delete(`/api/v1/admin/users/${member.body.id}/roles/SAFETY_REVIEWER`)
        .set(H)
        .set('Cookie', admin.cookie)
        .expect(204);

      const logs = await ctx
        .http()
        .get('/api/v1/admin/audit-logs?action=admin.role_granted')
        .set('Cookie', admin.cookie)
        .expect(200);
      expect(logs.body[0]).toMatchObject({
        actorUserId: admin.id,
        targetId: member.body.id,
        metadata: { role: 'SAFETY_REVIEWER' },
      });
    });

    it('cannot grant PARTICIPANT — participation is only by the person’s own activation', async () => {
      const admin = await makeSuperAdmin();
      const memberCookie = await signIn(ctx, MEMBER.phone, MEMBER.e164);
      const member = await ctx.http().get('/api/v1/auth/me').set('Cookie', memberCookie);
      for (const role of ['PARTICIPANT', 'MATCHMAKER']) {
        await ctx
          .http()
          .post(`/api/v1/admin/users/${member.body.id}/roles`)
          .set(H)
          .set('Cookie', admin.cookie)
          .send({ role })
          .expect(400);
      }
    });

    it('prevents a super admin from removing their own super-admin role', async () => {
      const admin = await makeSuperAdmin();
      const res = await ctx
        .http()
        .delete(`/api/v1/admin/users/${admin.id}/roles/SUPER_ADMIN`)
        .set(H)
        .set('Cookie', admin.cookie);
      expect(res.status).toBe(409);
    });
  });
});
