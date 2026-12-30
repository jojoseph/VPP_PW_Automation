import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { getEnvironment, requireEnv } from './src/utils/env';
import { allureResults } from './src/utils/global-setup';
import { chosenLanguages } from './src/utils/language';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// Stop early, with a clear message, if the environment is missing or unknown.
getEnvironment(requireEnv('TEST_ENV'));

// A full game URL belongs to one player, who cannot play in two tabs.
const oneByOne = !!process.env.MULTI_GAME_URL || !!process.env.SINGLE_GAME_URL;

const browser = { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } };
const languages = chosenLanguages();
const startedAt = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' });

export default defineConfig<{ chosenLanguage: string }>({
  testDir: './tests',
  timeout: 150_000, // GAME_008 loads the lobby twice.
  // The lobby usually needs 10-25 seconds. Its main.js alone has taken 38 seconds from QA.
  expect: { timeout: 60_000 },
  fullyParallel: true, // Every test has its own launch, so tests of one file can run together.
  workers: oneByOne ? 1 : 2, // QA stopped responding when four browsers launched together.
  retries: process.env.CI ? 1 : 0, // Every attempt gets a fresh launch URL.
  forbidOnly: !!process.env.CI,
  outputDir: 'test-results',
  globalSetup: './src/utils/global-setup.ts',
  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: 'reports/html',
        open: 'never',
        title: `Inspired Test Runner, ${startedAt.format(new Date())}`,
      },
    ],
    [
      'allure-playwright',
      {
        resultsDir: allureResults,
        detail: false, // Only the steps that the tests name, not every click.
        environmentInfo: {
          'Run started': startedAt.format(new Date()),
          Environment: process.env.TEST_ENV,
          Languages: languages.join(', ') || 'Default',
          Node: process.version,
        },
      },
    ],
  ],
  use: {
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    video: 'on',
    trace: 'retain-on-failure',
    // Set by global-setup.ts when parallel tests share one browser.
    connectOptions: process.env.SHARED_BROWSER_ADDRESS
      ? { wsEndpoint: process.env.SHARED_BROWSER_ADDRESS }
      : undefined,
  },
  // Every test runs once in each chosen language.
  projects: languages.length
    ? languages.map((code) => ({
        name: code,
        testIgnore: 'framework/**',
        use: { ...browser, chosenLanguage: code },
      }))
    : [{ name: 'chromium', use: browser }],
});
