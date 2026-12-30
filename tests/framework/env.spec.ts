import { test, expect } from '@playwright/test';
import { environments } from '../../environments';
import { getEnvironment, requireEnv } from '../../src/utils/env';

test('FRAMEWORK_002: a known environment is loaded', () => {
  expect(Object.keys(environments)).not.toHaveLength(0);
  for (const name of Object.keys(environments)) {
    for (const url of Object.values(getEnvironment(name))) {
      expect(url, name).toMatch(/^https?:\/\//);
    }
  }
});

test('FRAMEWORK_003: an unknown environment is rejected', () => {
  expect(() => getEnvironment('unknown')).toThrow('Unknown environment "unknown"');
});

test('FRAMEWORK_004: a missing variable is named in the error', () => {
  expect(() => requireEnv('VARIABLE_THAT_IS_NOT_SET')).toThrow('VARIABLE_THAT_IS_NOT_SET');
});
