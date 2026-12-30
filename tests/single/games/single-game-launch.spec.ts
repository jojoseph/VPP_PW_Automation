import { test, expect } from '../../../src/fixtures/test';
import { readVideo } from '../../../src/utils/video';
import type { GameStatus } from '../../../src/utils/expected-games';
import { singlePlayer, symbolOf } from '../../../test-data/player';

const symbol = symbolOf(singlePlayer.currency);

test(
  'SINGLE_001: a valid launch opens the game with tiles, a balance and events',
  { tag: ['@single', '@smoke', '@positive', '@AC-02'] },
  async ({ game, launchUrl }) => {
    await game.launch(launchUrl);
    await expect(game.tiles.first().describe('the first tile')).toBeVisible();
    await expect(game.balance(symbol)).toBeVisible();
    await expect(game.events.first().describe('the first event')).toBeVisible();
    await expect(game.errorBox).toBeHidden();
  },
);

test(
  'SINGLE_002: every tile opens its game and shows events',
  { tag: ['@single', '@smoke', '@positive', '@AC-03'] },
  async ({ page, game, launchUrl }, testInfo) => {
    await game.launchAndReadConfig(launchUrl);
    const status: GameStatus[] = [];
    for (const [index, { name }] of (await game.listTiles()).entries()) {
      await test.step(`Open ${name}`, async () => {
        const { id, hasEvents } = await game.openTile(index);
        status.push({
          id: id || name,
          game: name,
          subGame: '',
          needed: true,
          state: hasEvents ? 'running' : 'down',
          video: await readVideo(page),
        });
      });
    }
    await testInfo.attach('game-status', {
      body: JSON.stringify(status),
      contentType: 'application/json',
    });
    expect(status.filter((item) => item.state !== 'running').map((item) => item.game)).toEqual([]);
    expect(new Set(status.map((item) => item.id)).size, 'One game on each tile').toBe(
      status.length,
    );
  },
);

test(
  'SINGLE_003: every tile has a name, an icon and LIVE or a time',
  { tag: ['@single', '@positive', '@AC-04'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await expect(async () => {
      for (const tile of await game.listTiles()) {
        expect(tile.name).toBeTruthy();
        expect(tile.hasIcon, `${tile.name} icon`).toBe(true);
        expect(tile.time, `${tile.name} time`).toMatch(/^live$|^\d{1,2}:\d{2}/i);
      }
    }).toPass({ timeout: 15_000 });
  },
);

const requiredParameters = [
  { id: 'SINGLE_004', name: 'sessionid' },
  { id: 'SINGLE_005', name: 'gameid' },
  { id: 'SINGLE_006', name: 'nogsoperatorid' },
  { id: 'SINGLE_007', name: 'currency' },
];
for (const { id, name } of requiredParameters) {
  test(
    `${id}: a launch without ${name} shows an error page and no games`,
    { tag: ['@single', '@negative', '@AC-05'] },
    async ({ game, launchUrl }) => {
      expect(launchUrl.searchParams.has(name), `${name} should be in the URL`).toBe(true);
      await test.step(`Remove ${name} from the launch link`, () => {
        launchUrl.searchParams.delete(name);
      });
      await game.launch(launchUrl);
      await expect(game.serverError).toBeVisible();
      await expect(game.tiles).toHaveCount(0);
    },
  );
}

test(
  'SINGLE_008: an unknown session shows an error and no balance',
  { tag: ['@single', '@negative', '@AC-06'] },
  async ({ game, launchUrl, network }) => {
    await test.step('Replace the session with an unknown one', () => {
      launchUrl.searchParams.set('sessionid', '00000000-0000-0000-0000-000000000000');
    });
    await game.launchAndReadConfig(launchUrl);
    // The server refuses the session. After a correct answer, the balance would follow at once.
    const signIn = () => network.log.calls.find((call) => call.name === 'Sign in');
    await expect.poll(() => signIn()?.problems.join()).toContain('answered with an error');
    await expect(game.balance(symbol)).toBeHidden();
    await expect(game.errorBox, 'A message should say that the session is not valid').toBeVisible();
  },
);
