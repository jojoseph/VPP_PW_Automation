import { test, expect } from '../../../src/fixtures/test';
import { expectAnyVisible } from '../../../src/utils/any-visible';
import { covers, slow } from '../../../src/utils/covers';
import { placeBet } from '../../../src/utils/game-server';
import { findTechnical } from '../../../src/utils/screen-text';

const stake = 1;

test(
  'LAU_002: the game keeps working when it is opened ten times',
  { tag: slow(covers('LAU-AC01', 'positive', 'LAU-002')) },
  async ({ game, network, launchUrl }) => {
    test.setTimeout(420_000);
    await game.launchAndReadConfig(launchUrl);
    for (let count = 2; count <= 10; count++) {
      await test.step(`Open the game, time ${count}`, async () => {
        await game.refresh();
        await expect(game.balance('$')).toBeVisible();
      });
    }
    const errors = network.log.console.filter((text) => text.startsWith('Script error'));
    expect(errors, 'Script errors in the console').toEqual([]);
  },
);

test(
  'LAU_004: a player without money can open the game and choose prices',
  { tag: covers('LAU-AC01', 'positive', 'LAU-004') },
  async ({ server, game, launchUrl }) => {
    server.showBalance(0);
    await game.launchAndReadConfig(launchUrl);
    await expect.poll(() => game.readBalanceText()).toBe('$0.00');
    await game.addBet();
    await expect(game.stake).toBeVisible();
  },
);

/** Each entry changes one value of a correct link. The game must refuse it. */
const refusedLinks = [
  { id: 'LAU_011', what: 'an unknown game', name: 'gameid', value: 'VPP_DoesNotExist' },
  { id: 'LAU_012', what: 'an unknown operator', name: 'nogsoperatorid', value: '999999' },
  { id: 'LAU_018', what: 'an empty session', name: 'sessionid', value: '' },
];
for (const { id, what, name, value } of refusedLinks) {
  test(
    `${id}: a link with ${what} is refused with an error`,
    { tag: covers('LAU-AC02', 'negative', id.replace('_', '-')) },
    async ({ game, launchUrl }) => {
      await test.step(`Set ${name} to "${value}" in the launch link`, () => {
        launchUrl.searchParams.set(name, value);
      });
      await game.launch(launchUrl);
      await expectAnyVisible('An error', [game.serverError, game.errorBox]);
      await expect(game.balance('$')).toBeHidden();
    },
  );
}

/** The game opens in the default language with these links. */
const defaultLinks = [
  { id: 'LAU_016', what: 'an unsupported language', name: 'language', value: 'xx-XX' },
  { id: 'LAU_017', what: 'no language', name: 'language', value: null },
  { id: 'LAU_027', what: 'no device', name: 'device', value: null },
];
for (const { id, what, name, value } of defaultLinks) {
  test(
    `${id}: a link with ${what} opens the game with its defaults`,
    { tag: covers('LAU-AC02', 'negative', value ? 'LAU-016' : 'LAU-017') },
    async ({ game, launchUrl }) => {
      await test.step(`${value ? `Set ${name} to ${value} in` : `Remove ${name} from`} the launch link`, () => {
        if (value) launchUrl.searchParams.set(name, value);
        else launchUrl.searchParams.delete(name);
      });
      await game.launchAndReadConfig(launchUrl);
      await expect(game.balance('$')).toBeVisible();
      const texts = await game.readTexts();
      expect(findTechnical(texts), 'Text keys instead of words').toEqual([]);
      expect(texts.join(' '), 'English words').toMatch(/account.*history.*game rules/i);
    },
  );
}

test(
  'LAU_019: a refresh keeps the chosen game and the balance',
  { tag: covers('LAU-AC03', 'positive', 'LAU-019') },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openTile(1);
    const balance = await game.readBalanceText();
    await game.refresh();
    await expect(game.tiles.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect.poll(() => game.readBalanceText()).toBe(balance);
  },
);

test(
  'LAU_021: the Back button leaves the game without an error, and places no bet',
  { tag: covers('LAU-AC03', 'positive', 'LAU-021') },
  async ({ page, game, network, launchUrl }) => {
    await page.goto(new URL('/virgo-wallet/', launchUrl).href);
    const before = page.url();
    await game.launchAndReadConfig(launchUrl);
    await test.step('Choose Back in the browser', () => page.goBack());
    await expect(page).toHaveURL(before);
    await test.step('Choose Forward in the browser', () => page.goForward());
    await expectAnyVisible('The game or a message', [
      game.tiles.first(),
      game.serverError,
      game.errorBox,
    ]);
    expect(network.log.calls.filter((call) => call.name === 'Place bet')).toEqual([]);
  },
);

test(
  'LAU_022: a refresh with a bet on the slip does not place it',
  { tag: covers('LAU-AC03', 'negative', 'LAU-022', 'SLP-014') },
  async ({ game, card, bets, network, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(2);
    await game.enterStakes(String(stake));
    const [balance, slip] = [await game.readBalance(), await bets.read()];
    await game.refresh();
    await expect.poll(() => game.readBalance()).toBe(balance);
    expect(network.log.calls.filter((call) => call.name === 'Place bet')).toEqual([]);
    // Everything stays, or nothing. The coloured prices must agree with it.
    await expect
      .poll(async () => [0, slip.length].includes(await bets.boxes.count()), 'The slip')
      .toBe(true);
    const left = await bets.read();
    if (left.length) expect(left, 'The slip after the refresh').toEqual(slip);
    else expect(await card.countMarked(), 'Coloured prices').toBe(0);
  },
);

test(
  'LAU_023: a refresh right after Place bet does not lose or double the bet',
  { tag: covers('LAU-AC03', 'negative', 'LAU-023') },
  async ({ server, game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.enterStakes(String(stake));
    const [balance, open] = [await game.readBalance(), await bets.count(bets.activeTab)];
    server.hold(placeBet);
    await game.placeBet();
    await test.step('Refresh before the answer arrives', () => game.refresh());
    await expect
      .poll(async () => {
        const taken = Math.round((balance - (await game.readBalance())) / stake);
        return { taken, listed: (await bets.count(bets.activeTab)) - open };
      }, 'The stake was taken once and the bet is listed once')
      .toEqual({ taken: 1, listed: 1 });
  },
);
