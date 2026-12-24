import { APP_CONFIG, type AppConfig } from '../src/config/env';
import { ExternalMonitorsService } from '../src/observability/external-monitors.service';
import { FailureLogService } from '../src/observability/failure-log.service';
import { SystemMonitorService } from '../src/observability/system-monitor.service';
import { api, createTestApp, resetDb, signInNamed, type TestContext } from './helpers';

// All people and numbers are fictional.
const MIN = 60_000;

describe('System health (ADR 0076)', () => {
  let ctx: TestContext;
  let monitor: SystemMonitorService;
  let failures: FailureLogService;
  let external: ExternalMonitorsService;
  let config: AppConfig;

  beforeAll(async () => {
    ctx = await createTestApp();
    monitor = ctx.app.get(SystemMonitorService);
    failures = ctx.app.get(FailureLogService);
    external = ctx.app.get(ExternalMonitorsService);
    config = ctx.app.get<AppConfig>(APP_CONFIG);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetDb(ctx);
    // The shared reset leaves these alone; this suite starts each test from a clean slate.
    await ctx.prisma.$executeRawUnsafe('TRUNCATE TABLE "system_incidents", "system_failure_buckets", "system_heartbeats"');
    monitor.probes = {};
  });

  async function person(n: number, name: string, ...roles: string[]) {
    const cookie = await signInNamed(ctx, `0803 610 00${String(n).padStart(2, "0")}`, `+23480361000${String(n).padStart(2, "0")}`, name);
    const user = await ctx.prisma.user.findFirstOrThrow({ where: { preferredName: name } });
    for (const role of roles) await ctx.prisma.userRole.create({ data: { userId: user.id, role: role as never } });
    return api(ctx, cookie);
  }

  it('is for super and operations admins only, and holds no names or ids of members', async () => {
    const member = await person(1, 'Bisola');
    const support = await person(2, 'Seun', 'SUPPORT_AGENT');
    const ops = await person(3, 'Ofure', 'OPERATIONS_ADMIN');
    await member.get('/admin/system').expect(403);
    await support.get('/admin/system').expect(403);
    await support.get('/admin/system/sentry').expect(403);
    const view = (await ops.get('/admin/system').expect(200)).body;
    expect(Object.keys(view).sort()).toEqual(['checkedAt', 'components', 'failures', 'incidents', 'monitoring', 'providers', 'queues', 'trackedSince']);
    expect(view.components.map((c: { key: string }) => c.key)).toEqual(['API', 'DATABASE', 'REDIS', 'WORKERS', 'EMAIL']);
    expect(view.components[0].days).toHaveLength(30);
    expect(view.failures.hours).toHaveLength(24);
    expect(JSON.stringify(view)).not.toMatch(/Bisola|Seun|Ofure/);
  });

  it('opens an incident after two failed checks, dates it from the first, and closes it when the part is back', async () => {
    const ops = await person(3, 'Ofure', 'OPERATIONS_ADMIN');
    const t0 = new Date(Date.now() - 10 * MIN);
    monitor.probes = {
      DATABASE: () => Promise.resolve({ status: 'down' as const, reason: 'timeout' }),
      REDIS: () => Promise.resolve({ status: 'ok' as const, latencyMs: 2 }),
      WORKERS: () => Promise.resolve({ status: 'off' as const }),
      EMAIL: () => Promise.resolve({ status: 'off' as const }),
    };
    await monitor.tick(t0);
    // One blip is not downtime.
    expect(await ctx.prisma.systemIncident.count()).toBe(0);
    await monitor.tick(new Date(t0.getTime() + MIN));
    const open = await ctx.prisma.systemIncident.findFirstOrThrow({ where: { component: 'DATABASE' } });
    expect(open).toMatchObject({ severity: 'DOWN', reason: 'timeout', endedAt: null });
    expect(open.startedAt.getTime()).toBe(t0.getTime());

    let view = (await ops.get('/admin/system').expect(200)).body;
    const db = view.components.find((c: { key: string }) => c.key === 'DATABASE');
    expect(db).toMatchObject({ status: 'down', reason: 'timeout' });
    expect(view.incidents[0]).toMatchObject({ component: 'DATABASE', severity: 'DOWN', endedAt: null });

    monitor.probes.DATABASE = () => Promise.resolve({ status: 'ok' as const, latencyMs: 3 });
    await monitor.tick(new Date(t0.getTime() + 4 * MIN));
    const closed = await ctx.prisma.systemIncident.findUniqueOrThrow({ where: { id: open.id } });
    expect(closed.endedAt?.getTime()).toBe(t0.getTime() + 4 * MIN);

    // Uptime counts from the first heartbeat; this app only just started, so move it back.
    await ctx.prisma.systemHeartbeat.update({ where: { id: 'api' }, data: { since: new Date(t0.getTime() - 60 * MIN) } });
    view = (await ops.get('/admin/system').expect(200)).body;
    const after = view.components.find((c: { key: string }) => c.key === 'DATABASE');
    expect(after.status).toBe('ok');
    const minutes = after.days.reduce((s: number, d: { downMinutes: number }) => s + d.downMinutes, 0);
    expect(minutes).toBeGreaterThanOrEqual(3);
    expect(after.uptime30d).toBeLessThan(1);
  });

  it('records a gap in the heartbeat as API downtime, and ends incidents an old process left open', async () => {
    const now = new Date();
    const lastBeat = new Date(now.getTime() - 12 * MIN);
    await ctx.prisma.systemHeartbeat.create({ data: { id: 'api', beatAt: lastBeat, bootAt: lastBeat, since: new Date(now.getTime() - 60 * MIN) } });
    await ctx.prisma.systemIncident.create({ data: { component: 'REDIS', severity: 'DOWN', reason: 'timeout', startedAt: new Date(now.getTime() - 20 * MIN) } });
    await monitor.recordBoot(now);
    const api = await ctx.prisma.systemIncident.findFirstOrThrow({ where: { component: 'API' } });
    expect(api).toMatchObject({ severity: 'DOWN', reason: 'not_running' });
    expect(api.startedAt.getTime()).toBe(lastBeat.getTime());
    expect(api.endedAt?.getTime()).toBe(now.getTime());
    const redis = await ctx.prisma.systemIncident.findFirstOrThrow({ where: { component: 'REDIS' } });
    expect(redis.endedAt?.getTime()).toBe(lastBeat.getTime());
    const beat = await ctx.prisma.systemHeartbeat.findUniqueOrThrow({ where: { id: 'api' } });
    // Uptime is still measured from the first ever beat.
    expect(beat.since.getTime()).toBe(now.getTime() - 60 * MIN);

    // A short gap (a deploy) is not downtime.
    await ctx.prisma.systemIncident.deleteMany();
    await monitor.recordBoot(new Date(now.getTime() + MIN));
    expect(await ctx.prisma.systemIncident.count()).toBe(0);
  });

  it('counts failures by hour with labels stripped of ids and addresses', async () => {
    const ops = await person(3, 'Ofure', 'OPERATIONS_ADMIN');
    failures.record('api', 'GET /api/v1/conversations/2b1f9a3e-5c4d-4e6f-8a9b-0c1d2e3f4a5b', 'TypeError');
    failures.record('api', 'GET /api/v1/conversations/2b1f9a3e-5c4d-4e6f-8a9b-0c1d2e3f4a5b', 'TypeError');
    failures.record('email', 'brevo', 'code 421');
    failures.record('job', 'notifications/invitation-email', 'EmailDeliveryError for ada@example.org');
    await failures.flush();
    failures.record('email', 'brevo', 'code 421');
    await failures.flush();

    const view = (await ops.get('/admin/system').expect(200)).body;
    expect(view.failures.last24h).toEqual({ api: 2, job: 1, email: 2, push: 0 });
    const names = view.failures.top.map((g: { name: string; type: string }) => `${g.name} ${g.type}`).join(' | ');
    expect(names).toContain('GET /api/v1/conversations/:id TypeError');
    expect(names).not.toMatch(/ada@|2b1f9a3e/);
    const lastHour = view.failures.hours[23];
    expect(lastHour).toMatchObject({ api: 2, email: 2, job: 1 });
  });

  it('counts a failed email send without changing what the caller sees', async () => {
    const ops = await person(3, 'Ofure', 'OPERATIONS_ADMIN');
    const { countingEmail } = await import('../src/email/counting-email');
    const failing = { name: 'brevo', send: () => Promise.reject(new Error('boom')) };
    await expect(countingEmail(failing, failures).send({ to: 'x@example.org', subject: 's', text: 't', html: 'h', tag: 'test' })).rejects.toThrow('boom');
    await failures.flush();
    const view = (await ops.get('/admin/system').expect(200)).body;
    expect(view.failures.top[0]).toMatchObject({ source: 'email', name: 'brevo', type: 'Error', count: 1 });
  });

  it('reads Sentry and PostHog with read-only keys, scrubs titles and keeps only Sentry links', async () => {
    const ops = await person(3, 'Ofure', 'OPERATIONS_ADMIN');
    expect((await ops.get('/admin/system/sentry').expect(200)).body).toMatchObject({ configured: false, projects: [] });
    expect((await ops.get('/admin/system/posthog').expect(200)).body).toMatchObject({ configured: false });

    const saved = config.monitoring;
    config.monitoring = {
      ...saved,
      sentry: { token: 'test-token-0000000000000000', org: 'example-org', projects: ['app', 'api'], apiUrl: 'https://de.sentry.io' },
      posthog: { key: 'phx_test_00000000000000000000', projectId: '42', host: 'https://eu.posthog.com' },
    };
    const calls: string[] = [];
    external.fetcher = ((url: string) => {
      calls.push(String(url));
      if (String(url).includes('/projects/example-org/app/')) {
        return Promise.resolve(new Response(
          JSON.stringify([
            { id: '1', shortId: 'APP-1', title: 'TypeError: failed for ada@example.org', level: 'error', count: '7', userCount: 3, firstSeen: '2026-12-20T10:00:00Z', lastSeen: '2026-12-24T09:00:00Z', permalink: 'https://example-org.sentry.io/issues/1/', stats: { '24h': [[0, 2], [1, 3]] } },
            { id: '2', shortId: 'APP-2', title: 'Other', permalink: 'https://evil.example.com/x' },
          ]),
          { status: 200, headers: { 'x-hits': '12' } },
        ));
      }
      if (String(url).includes('/projects/example-org/api/')) return Promise.resolve(new Response('{}', { status: 401 }));
      return Promise.resolve(new Response(JSON.stringify({ results: [[1234, 56, '2026-12-24T09:30:00Z']] }), { status: 200 }));
    }) as typeof fetch;
    try {
      const sentry = (await ops.get('/admin/system/sentry').expect(200)).body;
      expect(sentry.configured).toBe(true);
      const [app, apiProject] = sentry.projects;
      expect(app).toMatchObject({ slug: 'app', unresolved: 12, error: null });
      expect(app.issues[0]).toMatchObject({ shortId: 'APP-1', title: 'TypeError: failed for [email]', count: 7, users: 3, events24h: 5 });
      expect(app.issues[1].permalink).toBe('');
      expect(apiProject).toMatchObject({ slug: 'api', error: 'token_refused', issues: [] });
      // Cached: a second look within the minute doesn't call Sentry again.
      const before = calls.length;
      await ops.get('/admin/system/sentry').expect(200);
      expect(calls.length).toBe(before);

      const posthog = (await ops.get('/admin/system/posthog').expect(200)).body;
      expect(posthog).toMatchObject({ configured: true, events24h: 1234, devices24h: 56, lastEventAt: '2026-12-24T09:30:00Z', error: null, link: 'https://eu.posthog.com/project/42' });
    } finally {
      config.monitoring = saved;
    }
  });
});
