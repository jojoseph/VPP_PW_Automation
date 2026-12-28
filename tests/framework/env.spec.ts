import { test, expect } from '@playwright/test';
import { getEnvironment, requireEnv } from '../../src/utils/env';

test('FRAMEWORK_002: a known environment is loaded', () => {
  expect(getEnvironment('qa').launcherUrl).toMatch(/^https?:\/\//);
});

test('FRAMEWORK_003: an unknown environment is rejected', () => {
  expect(() => getEnvironment('unknown')).toThrow('Unknown environment "unknown"');
});

test('FRAMEWORK_004: a missing variable is named in the error', () => {
  expect(() => requireEnv('VARIABLE_THAT_IS_NOT_SET')).toThrow('VARIABLE_THAT_IS_NOT_SET');
});
