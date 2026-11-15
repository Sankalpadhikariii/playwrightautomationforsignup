import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  retries: 0,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: 'https://authorized-partner.vercel.app',
    video: 'on',
    screenshot: 'on',
    trace: 'on',
    launchOptions: { slowMo: 300 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});