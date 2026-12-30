import { rm } from 'node:fs/promises';
import { chromium, type FullConfig } from '@playwright/test';

/** The Test Runner app gives each run its own folder, so that runs do not mix. */
export const allureResults = process.env.ALLURE_RESULTS_DIR || 'allure-results';

/** Runs once before the tests. The returned function runs once after them. */
export default async function globalSetup(
  config: FullConfig,
): Promise<(() => Promise<void>) | undefined> {
  // A report never mixes in results from an older run.
  await rm(allureResults, { recursive: true, force: true });
  if (!process.env.SHARED_BROWSER) return;

  // One browser for every parallel test. Each test still has its own private tab and cookies.
  const server = await chromium.launchServer({
    headless: config.projects[0].use.headless ?? true,
    host: '127.0.0.1', // Only this PC may use it.
  });
  process.env.SHARED_BROWSER_ADDRESS = server.wsEndpoint();
  return () => server.close();
}
