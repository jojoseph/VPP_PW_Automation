import { test, expect } from '../../../src/fixtures/test';
import { covers } from '../../../src/utils/covers';
import { agreed, agreedGames } from '../../../test-data/single-games';

/** History shows no year, such as Dec 31 02:40 AM. A month after this one is of last year. */
const timeOf = (text: string) => {
  const now = new Date();
  const time = new Date(text.replace(/ (?=\d+:)/, ` ${now.getFullYear()} `));
  if (time.getTime() > now.getTime() + 86_400_000) time.setFullYear(now.getFullYear() - 1);
  return time.getTime();
};

test(
  'HIS_003: the newest bets are shown first, and the short list shows the newest one',
  { tag: covers('HIS-AC01', 'positive', 'HIS-003') },
  async ({ page, game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await expect(history.bets.first()).toBeVisible();
    const short = (
      await page
        .frameLocator('#appIframe')
        .locator('img[alt$=" sport"]')
        .first()
        .locator('xpath=ancestor::div[.//h6][1]')
        .innerText()
    ).replace(/\s+/g, ' ');
    await history.open();
    const bets = await history.read();
    expect(short, 'The short list beside the game').toContain(bets[0].time);
    const times = bets.map((bet) => timeOf(bet.time));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  },
);

test(
  'HIS_004: more bets are loaded while the list is scrolled, and none is doubled',
  { tag: covers('HIS-AC01', 'positive', 'HIS-004') },
  async ({ page, game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    const first = await history.bets.count();
    expect(first, 'Bets on the first page').toBe(agreed.historyPage);
    const ids: string[] = [];
    page.on('response', async (response) => {
      if (/\/bet-history/.test(response.url())) {
        ids.push(...((await response.text()).match(/"gameCycleId":"[^"]+"/gi) ?? []));
      }
    });
    await history.loadMore();
    await expect.poll(() => history.bets.count(), 'Bets after scrolling').toBeGreaterThan(first);
    expect(new Set(ids).size, 'Bets that were loaded twice').toBe(ids.length);
  },
);

test(
  'HIS_006: a player without bets sees a friendly message in History',
  { tag: covers('HIS-AC01', 'positive', 'HIS-006') },
  async ({ page, game, history, launchUrl }) => {
    await test.step('Use a player without bets (simulated by the test)', () =>
      page.route(/\/bet-history/, (route) => route.fulfill({ json: [] })));
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    await expect(history.message('historyEmpty')).toBeVisible();
    await expect(history.bets).toHaveCount(0);
  },
);

test(
  'HIS_010: the filter for winners shows only bets that were paid',
  { tag: covers('HIS-AC02', 'positive', 'HIS-010') },
  async ({ game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    await history.applyFilters([], true);
    const bets = await history.read();
    expect(bets.length, 'Winning bets').toBeGreaterThan(0);
    expect(bets.filter((bet) => !(bet.won > 0))).toEqual([]);
  },
);

test(
  'HIS_011: the filter for a game shows only bets of that game',
  { tag: covers('HIS-AC02', 'positive', 'HIS-011') },
  async ({ game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    for (const { key, tile } of agreedGames) {
      const name = (await history.gameFilters.allInnerTexts()).find((text) => tile.test(text))!;
      expect(name, `The filter of ${key}`).toBeTruthy();
      await history.applyFilters([name]);
      const bets = await history.read();
      expect
        .soft(
          bets.filter((bet) => !tile.test(bet.game)).map((bet) => bet.game),
          `Other games with the filter ${key}`,
        )
        .toEqual([]);
      await history.clearFilters();
    }
  },
);

test(
  'HIS_012: "Yesterday" shows only bets of that day in the local time of the player',
  { tag: covers('HIS-AC02', 'positive', 'HIS-012') },
  async ({ game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    await history.applyFilters(['Yesterday']);
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    const [end, start] = [day.getTime(), day.getTime() - 86_400_000];
    const wrong = (await history.read())
      .map((bet) => bet.time)
      .filter((time) => timeOf(time) < start || timeOf(time) >= end);
    expect(wrong, 'Bets of other days').toEqual([]);
  },
);

test(
  'HIS_013: filters work together, and Clear all shows every bet again',
  { tag: covers('HIS-AC02', 'positive', 'HIS-013', 'HIS-015') },
  async ({ game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    const all = await history.read();
    const { tile } = agreedGames.find(({ tile: name }) => name.test(all[0].game))!;
    const name = (await history.gameFilters.allInnerTexts()).find((text) => tile.test(text))!;
    await history.applyFilters([name, 'Last month'], true);
    const some = await history.read();
    expect(some.filter((bet) => !tile.test(bet.game) || !(bet.won > 0))).toEqual([]);
    await history.clearFilters();
    await expect(history.winnersOnly).not.toBeChecked();
    expect(await history.read(), 'After Clear all').toEqual(all);
    await history.applyFilters([], true);
    await history.back();
    await history.open();
    await expect(history.winnersOnly, 'After History was left').not.toBeChecked();
    expect(await history.read(), 'After History was left').toEqual(all);
  },
);

test(
  'HIS_014: filters without a match show a message, and can still be changed',
  { tag: covers('HIS-AC02', 'negative', 'HIS-014') },
  async ({ page, game, history, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await history.open();
    await test.step('Let the server find no bets (simulated by the test)', () =>
      page.route(/\/bet-history/, (route) => route.fulfill({ json: [] })));
    await history.applyFilters(['Yesterday'], true);
    await expect(history.message('historyNoMatch')).toBeVisible();
    await page.unroute(/\/bet-history/);
    await history.clearFilters();
    await expect(history.bets.first()).toBeVisible();
  },
);
