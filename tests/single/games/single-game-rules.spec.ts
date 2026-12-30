import { test, expect } from '../../../src/fixtures/test';
import { showProblem } from '../../../src/utils/problem-picture';
import type { SingleGameHelp } from '../../../src/pages/SingleGameHelp';
import type { SingleGamePage } from '../../../src/pages/SingleGamePage';
import type { LobbyConfig } from '../../../src/utils/game-config';
import {
  compareRules,
  expectedRules,
  gameKey,
  impossibleValues,
  repeatedMarkets,
  type RuleValue,
} from '../../../src/utils/game-rules';
import { findTechnical } from '../../../src/utils/screen-text';

const rules = expectedRules();

async function openRules(game: SingleGamePage, help: SingleGameHelp, url: URL) {
  await game.launchAndReadConfig(url);
  const loaded = (await game.listTiles()).map((tile) => tile.name);
  await help.openRules();
  return { loaded, shown: await help.readRules() };
}

test(
  'RULES_001: GAME RULES opens the Help page with its general parts',
  { tag: ['@single', '@smoke', '@positive', '@AC-07'] },
  async ({ game, help, launchUrl }) => {
    const { shown } = await openRules(game, help, launchUrl);
    expect(shown.headings.length, 'Parts of the Help page').toBeGreaterThan(10);
    const version = Object.entries(shown.descriptions).at(-1)!;
    expect(version[1], 'The version at the end').toBeTruthy();
  },
);

test(
  'RULES_002: every loaded game has a description, stakes, RTP and betting terms',
  { tag: ['@single', '@smoke', '@positive', '@AC-08'] },
  async ({ game, help, launchUrl }) => {
    const { loaded, shown } = await openRules(game, help, launchUrl);
    const described = Object.entries(shown.descriptions)
      .filter(([, text]) => text)
      .map(([title]) => gameKey(title));
    const wanted = loaded.map(gameKey).sort();
    expect(
      wanted.filter((name) => !described.includes(name)),
      'No description',
    ).toEqual([]);
    const names = (list: string[]) => list.map(gameKey).sort();
    expect(names(shown.stakes.map((table) => table.game)), 'Games with stakes').toEqual(wanted);
    expect(names(shown.rtp.map((table) => table.game)), 'Games with RTP').toEqual(wanted);
    expect(names(shown.terms), 'Games with betting terms').toEqual(wanted);
  },
);

test(
  'RULES_003: with one loaded game, only that game is described',
  { tag: ['@single', '@positive', '@AC-09'] },
  async ({ page, game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const [{ name }] = await game.listTiles();
    const { id } = await game.openTile(0);
    await test.step(`Open a launch that offers only ${name} (simulated by the test)`, async () => {
      await page.route(/\/bms-logic\/embed\/v1\/config/, async (route) => {
        const response = await route.fetch();
        const config = (await response.json()) as LobbyConfig;
        const games = config.games.filter((item) => item.gameUid === id);
        // The configuration may not hold the game of the tile, so its ID is set.
        if (!games.length)
          games.push(Object.assign({}, config.games[0], { gameUid: id, channel: id }));
        await route.fulfill({ response, json: { ...config, games } });
      });
    });
    await game.launch(launchUrl);
    await expect(game.events.first().describe('the first event')).toBeVisible();
    await help.openRules();
    const { stakes, rtp } = await help.readRules();
    expect(
      stakes.map((table) => gameKey(table.game)),
      'Games with stakes',
    ).toEqual([gameKey(name)]);
    expect(
      rtp.map((table) => gameKey(table.game)),
      'Games with RTP',
    ).toEqual([gameKey(name)]);
  },
);

const values: { id: string; title: string; value: RuleValue }[] = [
  { id: 'RULES_004', title: 'Min Stake', value: 'min' },
  { id: 'RULES_005', title: 'Max Stake', value: 'max' },
  { id: 'RULES_006', title: 'Default Stake', value: 'default' },
  { id: 'RULES_007', title: 'RTP', value: 'rtp' },
];
for (const { id, title, value } of values) {
  test(
    `${id}: the ${title} of every market is the expected one`,
    { tag: ['@single', '@positive', '@AC-10'] },
    async ({ game, help, launchUrl }) => {
      const { loaded, shown } = await openRules(game, help, launchUrl);
      const tables = value === 'rtp' ? shown.rtp : shown.stakes;
      expect(compareRules(tables, rules, loaded, value), `${title} differs`).toEqual([]);
    },
  );
}

test(
  'RULES_008: X closes the Help page, and it can be opened again',
  { tag: ['@single', '@positive', '@AC-11'] },
  async ({ game, help, launchUrl }) => {
    await openRules(game, help, launchUrl);
    await help.closeRules();
    await expect(help.rules).toBeHidden();
    await help.openRules();
    await help.closeRules();
    await expect(help.rules).toBeHidden();
  },
);

test(
  'RULES_009: no game is described that is not loaded',
  { tag: ['@single', '@negative', '@AC-08'] },
  async ({ game, help, launchUrl }) => {
    const { loaded, shown } = await openRules(game, help, launchUrl);
    const open = new Set(loaded.map(gameKey));
    const all = [...shown.stakes, ...shown.rtp].map((table) => table.game).concat(shown.terms);
    expect(
      all.filter((name) => !open.has(gameKey(name))),
      'Not loaded',
    ).toEqual([]);
  },
);

test(
  'RULES_010: the rules hold no empty, impossible or technical values',
  { tag: ['@single', '@negative', '@AC-12'] },
  async ({ game, help, launchUrl }) => {
    const { shown } = await openRules(game, help, launchUrl);
    expect(shown.stakes.length, 'Tables with stakes').toBeGreaterThan(0);
    expect(impossibleValues(shown.stakes, shown.rtp), 'Impossible values').toEqual([]);
    const texts = Object.entries(shown.descriptions).flat();
    // The version, such as feature/vpp-delta, comes last.
    expect(findTechnical(texts.slice(0, -1)), 'Technical text').toEqual([]);
  },
);

test(
  'RULES_011: a market is listed once for each game',
  { tag: ['@single', '@negative', '@AC-13'] },
  async ({ game, help, launchUrl }) => {
    const { shown } = await openRules(game, help, launchUrl);
    expect(repeatedMarkets(shown.rtp), 'Listed more than once').toEqual([]);
    expect(repeatedMarkets(shown.stakes), 'Listed more than once').toEqual([]);
  },
);

test(
  'RULES_012: the slip suggests the Default Stake in every game',
  { tag: ['@single', '@positive', '@AC-14'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const wrong: string[] = [];
    for (const [index, { name }] of (await game.listTiles()).entries()) {
      await test.step(`Put a bet of ${name} on the slip`, async () => {
        const { hasEvents } = await game.openTile(index);
        if (!hasEvents) return;
        const stake = await game.addBet();
        if (stake !== rules.stakes.default) {
          wrong.push(`${name} suggests ${stake}`);
          await showProblem(game.stake, `${name} suggests ${stake}`);
        }
        await game.clearSlip();
      });
    }
    expect(wrong, `The Default Stake is ${rules.stakes.default}`).toEqual([]);
  },
);

test(
  'RULES_013: a bet can be placed with the smallest and the largest stake',
  { tag: ['@single', '@positive', '@AC-15'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    for (const stake of [rules.stakes.min, rules.stakes.max]) {
      // A lost key press must not look like a refused stake.
      await expect(async () => {
        await game.typeStake(stake.toFixed(2));
        expect(Number(await game.stake.inputValue())).toBe(stake);
      }).toPass({ timeout: 20_000 });
      await expect(game.placeButton).toBeVisible();
      await expect(game.stake).toHaveAttribute('aria-invalid', 'false');
    }
  },
);

test(
  'RULES_014: a stake outside the limits cannot be placed',
  { tag: ['@single', '@negative', '@AC-16'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    const { min, max } = rules.stakes;
    const wrong = ['0', (max + 0.01).toFixed(2), String(max * 5)];
    if (min > 0.01) wrong.push((min - 0.01).toFixed(2));
    for (const stake of wrong) {
      await game.typeStake(stake);
      await expect(game.placeButton).toBeHidden();
    }
  },
);

test(
  'RULES_015: letters, signs and a minus are not accepted as a stake',
  { tag: ['@single', '@negative', '@AC-17'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    for (const text of ['abc', '-1', '1e3', '$%']) {
      await test.step(`Type ${text}`, async () => {
        await game.typeStake('0');
        await game.typeStake(text);
        expect(await game.stake.inputValue(), 'Only digits stay').toMatch(/^[\d.,]*$/);
      });
    }
    await game.typeStake('abc');
    await expect(game.placeButton).toBeHidden();
  },
);
