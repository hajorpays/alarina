import { RedisThrottlerStorage } from '../src/common/throttle';

/** Shared rate-limit counts (security-controls gap): two API instances must see one count. */
describe('Redis rate-limit storage', () => {
  const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const a = new RedisThrottlerStorage(url);
  const b = new RedisThrottlerStorage(url);

  afterAll(async () => {
    await a.onApplicationShutdown();
    await b.onApplicationShutdown();
  });

  it('counts hits from two instances together and blocks past the limit', async () => {
    const key = `e2e-${Date.now()}-${Math.random()}`;
    const r1 = await a.increment(key, 2_000, 3, 0, 'default');
    const r2 = await b.increment(key, 2_000, 3, 0, 'default');
    const r3 = await a.increment(key, 2_000, 3, 0, 'default');
    const r4 = await b.increment(key, 2_000, 3, 0, 'default');
    expect([r1, r2, r3, r4].map((r) => r.totalHits)).toEqual([1, 2, 3, 4]);
    expect([r1, r2, r3].every((r) => !r.isBlocked)).toBe(true);
    expect(r4.isBlocked).toBe(true);
    expect(r4.timeToBlockExpire).toBeGreaterThan(0);
    expect(r1.timeToExpire).toBeLessThanOrEqual(2);
  });

  it('starts a fresh window once the old one expires', async () => {
    const key = `e2e-${Date.now()}-${Math.random()}`;
    for (let i = 0; i < 3; i++) await a.increment(key, 500, 2, 500, 'default');
    expect((await a.increment(key, 500, 2, 500, 'default')).isBlocked).toBe(true);
    await new Promise((r) => setTimeout(r, 700));
    const fresh = await b.increment(key, 500, 2, 500, 'default');
    expect(fresh.totalHits).toBe(1);
    expect(fresh.isBlocked).toBe(false);
  });

  it('keeps different throttlers and keys apart', async () => {
    const key = `e2e-${Date.now()}-${Math.random()}`;
    await a.increment(key, 2_000, 1, 0, 'default');
    expect((await a.increment(key, 2_000, 1, 0, 'other')).totalHits).toBe(1);
    expect((await a.increment(`${key}-x`, 2_000, 1, 0, 'default')).totalHits).toBe(1);
  });
});
