export type CaseType = 'positive' | 'negative' | 'boundary';

/**
 * The tags of a single game test. They link it to the test suite in the blueprint, in
 * 09-project-scenarios/single-game-suite: first its criterion, then the cases that it checks.
 * covers('SLP-AC01', 'positive', 'SLP-001') means criterion SG-SLP-AC01 and case SG-SLP-001.
 */
export function covers(criterion: string, type: CaseType, ...cases: string[]): string[] {
  return ['@single', `@${type}`, `@SG-${criterion}`, ...cases.map((id) => `@SG-${id}`)];
}

/**
 * For tests that wait for events or measure many times. The Test Runner app leaves them out of
 * Smoke and Sanity, which must be quick. They are in Regression.
 */
export const slow = (tags: string[]): string[] => [...tags, '@not-smoke', '@not-sanity'];
