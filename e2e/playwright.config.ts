import { defineConfig, devices } from '@playwright/test';

const rendererPort = 4173;
const sitePort = 4174;

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: [
    {
      command: `node serve.mjs renderer ${rendererPort}`,
      url: `http://127.0.0.1:${rendererPort}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `node serve.mjs site ${sitePort}`,
      url: `http://127.0.0.1:${sitePort}/hushkey/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
  projects: [
    {
      name: 'renderer',
      testMatch: /renderer.*\.spec\.ts/,
      use: { baseURL: `http://127.0.0.1:${rendererPort}` },
    },
    {
      name: 'site',
      testMatch: /site.*\.spec\.ts/,
      use: { baseURL: `http://127.0.0.1:${sitePort}` },
    },
  ],
});
