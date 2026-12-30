import { test, expect } from '../../src/fixtures/test';
import { player } from '../../test-data/player';

test(
  'GAME_001: a valid launch opens the lobby with a balance and events',
  { tag: ['@games', '@smoke', '@positive', '@AC-02'] },
  async ({ lobby, launchUrl }) => {
    await lobby.launch(launchUrl);

    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
    await expect(lobby.events.first().describe('the first event')).toBeVisible();
    await expect(lobby.sessionError).toBeHidden();
  },
);

test(
  'GAME_002: an unknown launch token shows an error',
  { tag: ['@games', '@negative', '@AC-05'] },
  async ({ lobby, launchUrl }) => {
    await test.step('Replace the launch token with an unknown one', () => {
      launchUrl.searchParams.set('launchToken', '00000000-0000-0000-0000-000000000000');
    });
    await lobby.launch(launchUrl);

    await expect(lobby.sessionError).toBeVisible();
    await expect(lobby.balance(player.balanceSymbol)).toBeHidden();
  },
);

const requiredParameters = [
  { id: 'GAME_003', name: 'launchToken' },
  { id: 'GAME_004', name: 'gameId' },
  { id: 'GAME_005', name: 'currencyCode' },
];

for (const { id, name } of requiredParameters) {
  test(
    `${id}: a launch without ${name} shows an error page and no games`,
    { tag: ['@games', '@negative', '@AC-06'] },
    async ({ lobby, launchUrl }) => {
      expect(launchUrl.searchParams.has(name), `${name} should be in the URL`).toBe(true);
      await test.step(`Remove ${name} from the launch link`, () => {
        launchUrl.searchParams.delete(name);
      });
      await lobby.launch(launchUrl);

      await expect(lobby.serverError).toBeVisible();
      await expect(lobby.gameTabs).toHaveCount(0);
    },
  );
}

test(
  'GAME_006: the menu lists the games from the backend configuration in order',
  { tag: ['@games', '@smoke', '@positive', '@AC-03'] },
  async ({ lobby, launchUrl }, testInfo) => {
    const menu = await lobby.launchAndReadConfig(launchUrl);
    expect(menu.length, 'The backend should enable at least one game').toBeGreaterThan(0);

    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
    await expect
      .poll(async () => (await lobby.listGames()).map((game) => game.category))
      .toEqual(menu);

    await testInfo.attach('games.json', {
      body: JSON.stringify(await lobby.listGames(), null, 2),
      contentType: 'application/json',
    });
  },
);

test(
  'GAME_007: every game in the menu can be opened',
  { tag: ['@games', '@regression', '@positive', '@AC-04'] },
  async ({ lobby, launchUrl }) => {
    const menu = await lobby.launchAndReadConfig(launchUrl);
    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();

    await expect(lobby.events.first().describe('the first event')).toBeVisible();

    for (const name of menu) {
      await test.step(`Open ${name}`, async () => {
        await lobby.openGame(name);
        await expect.poll(() => lobby.selectedGame()).toBe(name);
      });
    }
  },
);

test(
  'GAME_008: a launch URL cannot be used twice',
  { tag: ['@games', '@negative', '@AC-05'] },
  async ({ lobby, launchUrl }) => {
    await lobby.launch(launchUrl);
    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();

    await lobby.launch(launchUrl);
    await expect(lobby.sessionError).toBeVisible();
  },
);

test(
  'GAME_009: an unsupported jurisdiction shows an error',
  { tag: ['@games', '@negative', '@AC-07'] },
  async ({ lobby, launchUrl }) => {
    await test.step('Change the jurisdiction to ZZ', () => {
      launchUrl.searchParams.set('jurisdiction', 'ZZ');
    });
    await lobby.launch(launchUrl);

    await expect(lobby.sessionError).toBeVisible();
    await expect(lobby.balance(player.balanceSymbol)).toBeHidden();
  },
);

const unknownValues = [
  { id: 'GAME_010', name: 'gameId', value: 'NOT_A_GAME', symbol: player.balanceSymbol },
  { id: 'GAME_011', name: 'currencyCode', value: 'XXX', symbol: '' },
  { id: 'GAME_012', name: 'language', value: 'xx-XX', symbol: player.balanceSymbol },
  { id: 'GAME_013', name: 'mode', value: 'Unknown', symbol: player.balanceSymbol },
];

for (const { id, name, value, symbol } of unknownValues) {
  test(
    `${id}: an unknown ${name} still opens the lobby`,
    { tag: ['@games', '@negative', '@AC-08'] },
    async ({ lobby, launchUrl }) => {
      await test.step(`Change ${name} to ${value}`, () => {
        launchUrl.searchParams.set(name, value);
      });
      await lobby.launch(launchUrl);

      await expect(lobby.balance(symbol)).toBeVisible();
      await expect(lobby.events.first().describe('the first event')).toBeVisible();
      await expect(lobby.sessionError).toBeHidden();
    },
  );
}
