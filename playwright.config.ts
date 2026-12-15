import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: { baseURL: 'http://localhost:5173', screenshot: 'on' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'npm run dev -w api', url: 'http://localhost:3001/api/health', reuseExistingServer: !process.env.CI, timeout: 120000 },
    { command: 'npm run dev -w web', url: 'http://localhost:5173', reuseExistingServer: !process.env.CI, timeout: 120000 },
  ],
});
