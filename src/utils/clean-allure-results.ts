import { rm } from 'node:fs/promises';

/** Runs once before the tests, so a report never mixes in results from an older run. */
export default async function cleanAllureResults(): Promise<void> {
  await rm('allure-results', { recursive: true, force: true });
}
