import { expect, test } from '@playwright/test';
import { checkProfileName, readProfile } from '../../src/utils/run-profile';
import { redact } from '../../src/utils/summary-reporter';

const tests = [
  { id: 'A_001', title: 'opens', file: 'games/a.spec.ts', criterion: 'AC-01', tags: [] },
  { id: 'A_002', title: 'closes', file: 'games/a.spec.ts', criterion: 'AC-01', tags: [] },
];
const environments = {
  qa: { launcherUrl: 'http://qa.example/start', walletUrl: 'https://wallet.example/' },
};
const read = (settings: object, ids: unknown = ['A_002']) =>
  readProfile({ version: 1, tests: { ids }, settings }, tests, environments);

test('FRAMEWORK_008: a run profile becomes a Playwright run', () => {
  expect(read({ environment: 'qa', playerId: '7', browsers: 2, retries: 1 })).toEqual({
    env: { TEST_ENV: 'qa', PLAYER_ID: '7' },
    args: ['--workers=2', '--retries=1'],
    testList: ['games/a.spec.ts › A_002: closes'],
  });
  expect(read({}).args).toEqual(['--workers=1', '--retries=0']);
  expect(read({ languages: 'es-ES,el-GR' }).env).toEqual({ LANGUAGES: 'es-ES,el-GR' });
  // Three tabs of one browser, for a single game.
  expect(read({ tabs: 3, singlePlayerId: 'A' })).toMatchObject({
    env: { SHARED_BROWSER: '1', SINGLE_PLAYER_ID: 'A' },
    args: ['--workers=3', '--retries=0'],
  });
});

test('FRAMEWORK_009: a run profile cannot ask for anything that is not approved', () => {
  for (const settings of [
    { environment: 'live' },
    { launcherUrl: 'http://evil.example/' },
    { launcherUrl: 'http://qa.example/?launchToken=x' },
    { browsers: 3 },
    { tabs: 4 },
    { tabs: 2, browsers: 2 },
    { walletUrl: 'https://evil.example/' },
    // A full game URL holds a session, so it is never part of a profile.
    { singleGameUrl: 'https://wallet.example/?sessionid=x' },
    { retries: 9 },
    { languages: 'xx-XX' },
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
