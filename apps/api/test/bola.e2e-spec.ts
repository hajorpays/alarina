import { execFileSync } from 'node:child_process';
import { createTestApp, resetDb, type TestContext } from './helpers';
import { probeAsStranger } from './bola-probe';

/**
 * A stranger against the seeded world of circles, members, passes, offers, visit requests,
 * interests, chats, spotlights and photos (OWASP API1, ADR 0050). See bola-probe.ts.
 */
describe('Object-level access: a stranger with every id', () => {
  let ctx: TestContext;
  jest.setTimeout(900_000);

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDb(ctx);
    // The fictional seed, against this test database (the environment is the test one).
    execFileSync(process.execPath, [require.resolve('ts-node/dist/bin.js'), '--transpile-only', 'prisma/seed.ts'], {
      env: process.env,
      stdio: 'pipe',
    });
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('gets nothing from any member route with anyone else’s id', async () => {
    const { hits, unchecked, requests } = await probeAsStranger(ctx);
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ requests, unchecked, hits: hits.slice(0, 30), hitRoutes: [...new Set(hits.map((h) => h.route))] }, null, 1));
    expect(unchecked).toEqual([]);
    expect(hits).toEqual([]);
  });
});
