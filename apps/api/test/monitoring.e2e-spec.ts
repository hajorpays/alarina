import { Prisma } from '@prisma/client';
import { SessionService } from '../src/auth/session.service';
import { ErrorReporter } from '../src/observability/error-reporter';
import { createTestApp, H, signIn, type TestContext } from './helpers';

const TOKEN = 'test-metrics-token-0123456789abcdef0123456789';

describe('Monitoring (ADR 0018)', () => {
  describe('with METRICS_TOKEN unset', () => {
    let ctx: TestContext;
    beforeAll(async () => {
      delete process.env.METRICS_TOKEN;
      ctx = await createTestApp();
    });
    afterAll(() => ctx.app.close());

    it('the metrics endpoint does not exist', async () => {
      const res = await ctx
        .http()
        .get('/api/v1/health/metrics')
        .set('Authorization', `Bearer ${TOKEN}`);
      expect(res.status).toBe(404);
    });
  });

  describe('with METRICS_TOKEN set', () => {
    let ctx: TestContext;
    beforeAll(async () => {
      process.env.METRICS_TOKEN = TOKEN;
      ctx = await createTestApp();
    });
    afterAll(async () => {
      delete process.env.METRICS_TOKEN;
      await ctx.app.close();
    });
    afterEach(() => jest.restoreAllMocks());

    const scrape = () =>
      ctx.http().get('/api/v1/health/metrics').set('Authorization', `Bearer ${TOKEN}`);

    it('refuses a missing or wrong token, and ignores the session cookie', async () => {
      expect((await ctx.http().get('/api/v1/health/metrics')).status).toBe(401);
      const wrong = await ctx
        .http()
        .get('/api/v1/health/metrics')
        .set('Authorization', `Bearer ${TOKEN.slice(0, -1)}x`);
      expect(wrong.status).toBe(401);
      const short = await ctx.http().get('/api/v1/health/metrics').set('Authorization', 'Bearer x');
      expect(short.status).toBe(401);
      const cookie = await signIn(ctx, '0803 900 0001', '+2348039000001');
      const withCookie = await ctx
        .http()
        .get('/api/v1/health/metrics')
        .set(H)
        .set('Cookie', cookie);
      expect(withCookie.status).toBe(401);
    });

    it('exposes request, process, queue and realtime metrics labelled by route template only', async () => {
      const id = '6f1f7f2e-1111-4222-8333-944455556666';
      await ctx.http().get(`/api/v1/introductions/${id}`).set(H); // 401, but routed
      await ctx.http().get(`/api/v1/no-such-route/${id}?phone=08030000000`).set(H); // 404
      const res = await scrape();
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.headers['cache-control']).toBe('no-store');
      const body = res.text;
      expect(body).toContain('alarina_http_requests_total');
      expect(body).toMatch(
        /alarina_http_requests_total\{method="GET",route="\/api\/v1\/introductions\/:id",status="401"\} \d+/,
      );
      expect(body).toMatch(/route="unmatched",status="404"/);
      expect(body).toContain('alarina_http_request_duration_seconds_bucket');
      expect(body).toContain('alarina_process_cpu_user_seconds_total');
      expect(body).toContain('alarina_realtime_connections');
      expect(body).toContain('alarina_queue_jobs');
      expect(body).toContain('alarina_notifications_overdue');
      // No identifiers or query values ever become labels.
      expect(body).not.toContain(id);
      expect(body).not.toContain('08030000000');
      expect(body).not.toContain('+234');
    });

    it('unhandled errors return a generic 500, count by type and report no database message', async () => {
      const reporter = ctx.app.get(ErrorReporter);
      const report = jest.spyOn(reporter, 'report');
      const logged: unknown[] = [];
      // Capture what the default reporter would write.
      jest
        .spyOn((reporter as unknown as { logger: { error: (o: unknown) => void } }).logger, 'error')
        .mockImplementation((o: unknown) => void logged.push(o));
      jest
        .spyOn(ctx.app.get(SessionService), 'resolve')
        .mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError(
            'Unique constraint failed on phone +2348039000002 (Ada Obi)',
            { code: 'P2002', clientVersion: 'test' },
          ),
        );

      const res = await ctx.http().get('/api/v1/auth/me').set(H).set('Cookie', 'alarina_session=x');
      expect(res.status).toBe(500);
      expect(res.body.message).toBe('Something went wrong on our side. Please try again.');
      expect(JSON.stringify(res.body)).not.toContain('P2002');

      expect(report).toHaveBeenCalledTimes(1);
      expect(report.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', route: '/api/v1/auth/me' });
      const line = JSON.stringify(logged);
      expect(line).toContain('PrismaClientKnownRequestError');
      expect(line).toContain('P2002');
      expect(line).not.toContain('+234');
      expect(line).not.toContain('Ada Obi');
      expect(line).not.toContain('Unique constraint');

      expect((await scrape()).text).toMatch(
        /alarina_unhandled_errors_total\{type="PrismaClientKnownRequestError"\} [1-9]/,
      );
    });
  });
});
