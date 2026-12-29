import { expect, test } from '@playwright/test';
import { checkProfileName, readProfile } from '../../src/utils/run-profile';
import { redact } from '../../src/utils/summary-reporter';

const tests = [
  { id: 'A_001', title: 'opens', file: 'games/a.spec.ts', criterion: 'AC-01', tags: [] },
  { id: 'A_002', title: 'closes', file: 'games/a.spec.ts', criterion: 'AC-01', tags: [] },
];
const environments = { qa: { launcherUrl: 'http://qa.example/start' } };
const read = (settings: object, ids: unknown = ['A_002']) =>
  readProfile({ version: 1, tests: { ids }, settings }, tests, environments);

test('FRAMEWORK_008: a run profile becomes a Playwright run', () => {
  expect(read({ environment: 'qa', playerId: '7', browsers: 2, retries: 1 })).toEqual({
    env: { TEST_ENV: 'qa', PLAYER_ID: '7' },
    args: ['--workers=2', '--retries=1'],
    testList: ['games/a.spec.ts › A_002: closes'],
  });
  expect(read({}).args).toEqual(['--workers=1', '--retries=0']);
});

test('FRAMEWORK_009: a run profile cannot ask for anything that is not approved', () => {
  for (const settings of [
    { environment: 'live' },
    { launcherUrl: 'http://evil.example/' },
    { launcherUrl: 'http://qa.example/?launchToken=x' },
    { browsers: 3 },
    { retries: 9 },
    { NODE_OPTIONS: '--import=x' },
    { playerId: 7 },
  ]) {
    expect(() => read(settings), JSON.stringify(settings)).toThrow();
  }
  expect(() => read({}, ['A_999'])).toThrow('Tests not found: A_999');
  expect(() => read({}, [])).toThrow('no tests');
  for (const name of ['', '../x', 'A', 'a b', 'a;b']) {
    expect(() => checkProfileName(name), name).toThrow();
  }
});

test('FRAMEWORK_010: the summary holds no launch links or tokens', () => {
  const text = redact('open http://qa.example/x?launchToken=abc now, "token":"abc"');
  expect(text).toBe('open [link removed] now, "token":"[removed]"');
});
