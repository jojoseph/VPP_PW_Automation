import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { getEnvironment, requireEnv } from './src/utils/env';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// Stop early, with a clear message, if the environment is missing or unknown.
getEnvironment(requireEnv('TEST_ENV'));

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 30_000 }, // The lobby needs 10-15 seconds to start.
  workers: 2, // QA stopped responding when four browsers launched together.
  retries: process.env.CI ? 1 : 0, // Every attempt gets a fresh launch URL.
  forbidOnly: !!process.env.CI,
  outputDir: 'test-results',
  globalSetup: './src/utils/clean-allure-results.ts',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
    [
      'allure-playwright',
      {
        resultsDir: 'allure-results',
        environmentInfo: { Environment: process.env.TEST_ENV, Node: process.version },
      },
    ],
  ],
  use: {
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    video: 'retain-on-first-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
  ],
});
