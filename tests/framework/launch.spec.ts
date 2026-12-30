import { test, expect } from '@playwright/test';
import { checkParams, findContract, launchValues } from '../../src/utils/api-contracts';
import { launchTypeOf } from '../../src/utils/launch-type';
import { describeAddress, hideSecrets } from '../../src/utils/network-log';
import { readVideo } from '../../src/utils/video';
import { playerFor, symbolOf } from '../../test-data/player';

test('FRAMEWORK_013: the folder of a test decides its launch type', () => {
  expect(launchTypeOf('C:\\single\\repo\\tests\\games\\a.spec.ts')).toBe('multi');
  expect(launchTypeOf('/repo/tests/single/api/a.spec.ts')).toBe('single');
  expect(launchTypeOf('single/games/a.spec.ts')).toBe('single');
});

test('FRAMEWORK_014: missing, empty and wrong parameters are named', () => {
  const launched = launchValues(
    new URL('https://game.example/?sessionid=x&currency=USD&language=en-US&nogsoperatorid=177'),
  );
  const address =
    'https://game.example/bms-logic/embed/v1/config?currencyCode=GBP&lang=en-US&brandId=&igpId=undefined&secureToken=x';
  const { name, problems, params } = describeAddress(address, 'single', launched);
  expect(name).toBe('Game configuration');
  expect(params.secureToken).toBe('[hidden]');
  expect(problems).toEqual([
    'The parameter "igpEndpointId" is missing',
    'The parameter "brandId" is empty',
    'The parameter "igpId" is undefined',
    'The parameter "currencyCode" is GBP, but the launch URL has USD',
  ]);
  // Some parameters are allowed to be empty.
  const history = findContract('/bms-logic/bet-history');
  expect(checkParams(new URLSearchParams('playerUid=1&channel='), history)).toEqual([]);
});

test('FRAMEWORK_015: sessions and signed tokens are hidden', () => {
  const text = hideSecrets(
    '{"jwtToken":"eyJhbGci.eyJzZXNz.t8t2", "next":"eyJhbGci.eyJzZXNz.t8t2"}',
  );
  expect(text).not.toContain('eyJ');
});

test('FRAMEWORK_016: live streams and recordings are told apart', async ({ page }) => {
  await page.setContent('<video style="width:300px"></video>', { waitUntil: 'commit' });
  await page.evaluate(() => {
    const stream = document.createElement('canvas').captureStream();
    document.querySelector('video')!.srcObject = stream;
  });
  expect(await readVideo(page, 1_000)).toBe('Streaming');
  await page.setContent('<video style="width:300px"></video>', { waitUntil: 'commit' });
  await page.evaluate(() =>
    Object.defineProperty(document.querySelector('video')!, 'duration', { value: 90 }),
  );
  expect(await readVideo(page, 1_000)).toBe('Canned Contents');
  await page.setContent('<p>No video</p>', { waitUntil: 'commit' });
  expect(await readVideo(page, 0)).toBe('Not found');
});

test('FRAMEWORK_017: parallel tests use different players, and a currency has its symbol', () => {
  const ids = [0, 1, 2].map((index) => playerFor({ id: 'JoBet123' }, index).id);
  expect(ids).toEqual(['JoBet123', 'JoBet1232', 'JoBet1233']);
  expect([symbolOf('USD'), symbolOf('GBP')]).toEqual(['$', '£']);
});
