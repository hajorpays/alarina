import { expect, test } from '@playwright/test';

test.describe('admin dashboard, signed out', () => {
  test('every page answers with strict security headers', async ({ request }) => {
    for (const path of ['/', '/members', '/safety', '/settings']) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      const h = res.headers();
      expect(h['x-frame-options']).toBe('DENY');
      expect(h['x-robots-tag']).toContain('noindex');
      expect(h['referrer-policy']).toBe('no-referrer');
      expect(h['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
      expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    }
  });

  test('a signed-out visitor sees staff sign-in, never dashboard data', async ({ page }) => {
    await page.goto('/safety');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.getByLabel('Work email')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
  });

  test('the API proxy refuses staff routes without a session', async ({ request }) => {
    const res = await request.get('/api/v1/admin/overview');
    expect(res.status()).toBe(401);
  });
});
