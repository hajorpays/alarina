#!/usr/bin/env node
/**
 * Local load test (Phase 7). No dependencies: Node 20+ fetch with a fixed number of concurrent
 * workers per scenario. Results are a baseline for a single local instance, not a capacity promise.
 *
 * Usage:
 *   node scripts/load-test.mjs [baseUrl] [seconds] [concurrency]
 *   e.g. node scripts/load-test.mjs http://localhost:4100 20 25
 *
 * The API must run with the mock SMS provider (development or test) so the script can sign a
 * fictional account in through /api/v1/dev/sms-outbox. Run it with DISABLE_IP_THROTTLE=true and
 * NODE_ENV=test so the per-IP limiter (120/min) measures the server rather than the limiter —
 * see docs/operations/load-test.md. Never point this at staging or production.
 */
const BASE = (process.argv[2] ?? 'http://localhost:4100').replace(/\/$/, '');
const SECONDS = Number(process.argv[3] ?? 20);
const CONCURRENCY = Number(process.argv[4] ?? 25);
const H = { 'x-alarina-client': 'web', 'content-type': 'application/json' };
// Fictional number reserved for load testing.
const PHONE = '0809 999 0001';

if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error('Refusing to run against a non-local host.');
  process.exit(1);
}

async function signIn() {
  const req = await fetch(`${BASE}/api/v1/auth/otp/request`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ phone: PHONE }),
  });
  if (req.status !== 202) throw new Error(`OTP request failed: ${req.status}`);
  const out = await (await fetch(`${BASE}/api/v1/dev/sms-outbox`)).json();
  const msg = out.messages.find((m) => m.to === '+2348099990001');
  const code = msg?.body.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error('No OTP in the dev outbox (is SMS_PROVIDER=mock?)');
  const res = await fetch(`${BASE}/api/v1/auth/otp/verify`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ phone: PHONE, code, acceptTerms: true, confirmAdult: true }),
  });
  if (res.status !== 200) throw new Error(`OTP verify failed: ${res.status}`);
  return res.headers.getSetCookie()[0].split(';')[0];
}

function pct(sorted, p) {
  return sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
    : 0;
}

async function run(name, path, headers) {
  const lat = [];
  const statuses = {};
  let errors = 0;
  const end = Date.now() + SECONDS * 1000;
  async function worker() {
    while (Date.now() < end) {
      const t = performance.now();
      try {
        const r = await fetch(`${BASE}${path}`, { headers });
        await r.arrayBuffer();
        statuses[r.status] = (statuses[r.status] ?? 0) + 1;
      } catch {
        errors++;
      }
      lat.push(performance.now() - t);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  lat.sort((a, b) => a - b);
  const row = {
    scenario: name,
    requests: lat.length,
    rps: Math.round(lat.length / SECONDS),
    p50: +pct(lat, 50).toFixed(1),
    p95: +pct(lat, 95).toFixed(1),
    p99: +pct(lat, 99).toFixed(1),
    max: +(lat.at(-1) ?? 0).toFixed(1),
    statuses: JSON.stringify(statuses),
    networkErrors: errors,
  };
  console.log(JSON.stringify(row));
  return row;
}

const cookie = await signIn();
const auth = { ...H, cookie };
console.log(
  `# ${new Date().toISOString()} ${BASE} ${SECONDS}s × ${CONCURRENCY} workers per scenario`,
);
const rows = [];
rows.push(await run('liveness', '/api/v1/health', H));
rows.push(await run('readiness (DB + Redis)', '/api/v1/health/ready', H));
rows.push(await run('unauthenticated /auth/me', '/api/v1/auth/me', H));
rows.push(await run('session /auth/me', '/api/v1/auth/me', auth));
rows.push(await run('participant view', '/api/v1/participants/me', auth));
rows.push(await run('conversation list', '/api/v1/conversations', auth));
rows.push(await run('introductions list', '/api/v1/introductions', auth));
console.table(rows);
