/**
 * Adds a photo on the built web app under the live site's own security rules (Caddyfile), against
 * stand-in API answers: the browser is given every file and answer here, nothing leaves this computer. The dev server doesn't have those rules, so a
 * rule that stops uploads only shows here (ADR 0075). Run before a release that touches either:
 *
 *   EXPO_PUBLIC_API_URL=https://check.test EXPO_PUBLIC_WEB_URL=https://check.test \
 *     pnpm --filter @alarina/mobile build:web
 *   pnpm --filter @alarina/mobile check:upload [folder, default dist]
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
// Playwright is the admin app's.
const { chromium } = createRequire(join(here, '../admin/package.json'))('@playwright/test');
const dist = resolve(process.argv[2] ?? join(here, 'dist'));
const photo = join(here, 'assets/images/people/w-kemi.jpg');
const rules = process.env.RULES ?? readFileSync(join(here, 'Caddyfile'), 'utf8').match(/Content-Security-Policy "([^"]+)"/)?.[1];
if (!rules) throw new Error('No Content-Security-Policy in the Caddyfile.');
/** Release builds only talk to https, so the build is made for this address; it's never reached. */
const ORIGIN = 'https://check.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };

const me = { id: 'u1', preferredName: 'Tolu', phoneMasked: null, emailMasked: 't***@example.com', roles: [], signInMethods: { google: false, apple: false }, createdAt: '2027-01-01T10:00:00Z', hasPhoto: false };
let uploaded = 0;
async function answer(route) {
  const req = route.request();
  const path = decodeURIComponent(new URL(req.url()).pathname);
  if (path.startsWith('/api/')) {
    if (req.method() === 'PUT' && path.endsWith('/participants/me/photos/0')) {
      uploaded = req.postDataBuffer()?.length ?? 0;
      me.hasPhoto = uploaded > 0;
      return route.fulfill({ json: {} });
    }
    return path.endsWith('/auth/me') ? route.fulfill({ json: me }) : route.fulfill({ status: 404, json: { message: 'n/a' } });
  }
  const file = resolve(join(dist, path));
  const found = file.startsWith(dist + sep) && existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html');
  return route.fulfill({ contentType: TYPES[extname(found)] ?? 'application/octet-stream', headers: { 'content-security-policy': rules }, body: readFileSync(found) });
}
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome' });
let failed = true;
try {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 851 }, serviceWorkers: 'block' })).newPage();
  const blocked = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && blocked.push(m.text().slice(0, 200)));
  await page.route(`${ORIGIN}/**`, answer);
  // Reports stay here too; SHOW_REPORTS prints what would have been sent.
  await page.route(/sentry\.io|posthog\.com/, (r) => {
    if (process.env.SHOW_REPORTS && /sentry/.test(r.request().url())) console.log('REPORT', r.request().postData());
    return r.fulfill({ status: 200, json: {} });
  });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
  const choose = page.getByRole('button', { name: 'Choose a Photo' });
  await choose.waitFor({ timeout: 30000 });
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
  await picker.setFiles(process.env.PHOTO ?? photo);
  await choose.waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
  const stuck = await choose.count();
  failed = uploaded === 0 || stuck > 0 || blocked.length > 0;
  console.log(failed ? 'FAILED: a photo can’t be added under the live rules.' : `OK: a photo was added (${uploaded} bytes) under the live rules.`);
  for (const b of new Set(blocked)) console.log('  blocked:', b);
  if (stuck) console.log('  page says:', await page.getByRole('alert').allInnerTexts());
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
