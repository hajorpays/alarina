import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end checks for the admin dashboard. Runs against a dashboard already serving on
 * ADMIN_URL (default http://localhost:3001), backed by a dev API. Signed-in flows need a staff
 * test account in the dev seed; the always-on checks below need none.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.ADMIN_URL ?? 'http://localhost:3001',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
