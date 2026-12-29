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
  timeout: 150_000, // GAME_008 loads the lobby twice.
  // The lobby usually needs 10-25 seconds. Its main.js alone has taken 38 seconds from QA.
  expect: { timeout: 60_000 },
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
        detail: false, // Only the steps that the tests name, not every click.
        environmentInfo: { Environment: process.env.TEST_ENV, Node: process.version },
      },
    ],
  ],
  use: {
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    video: 'on',
    trace: 'retain-on-failure',
    headless: false,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
  ],
});
