import { test, expect } from '../../../src/fixtures/test';
import { covers, slow } from '../../../src/utils/covers';
import { readFeed, shownTime } from '../../../src/utils/event-feed';
import { hasFormat, oddsFormats, winOf } from '../../../src/utils/odds';
import { marketOf } from '../../../src/utils/settlement';
import { singlePlayer } from '../../../test-data/player';
import { agreedGames, gameOf } from '../../../test-data/single-games';

const marketTests = { NFL: '001', NHL: '002', Soccer: '003', NBA: '004', Horses: '005' };
for (const { key, tile, top, markets, codes } of agreedGames) {
  test(
    `MKT_${marketTests[key]}: ${key} shows its agreed markets, and every selection has a price`,
    { tag: covers('MKT-AC01', 'positive', `MKT-${marketTests[key]}`) },
    async ({ page, game, card, network, launchUrl }) => {
      const { server } = await game.launchAndReadConfig(launchUrl);
      const id = await game.openGame(tile);
      await game.openEvent(2);
      await expect(card.prices.first().or(card.headings.first()).first()).toBeVisible();
      if (key === 'Horses') {
        const runners = (await readFeed(page, network, server, id))[2].racerList!.length;
        const shown = await card.readPrices();
        for (const market of ['Win', 'Place', 'Show']) {
          expect(
            shown.filter((price) => price.market === market),
            `Prices of ${market}`,
          ).toHaveLength(runners);
        }
        for (const kind of ['Exacta', 'Trifecta'] as const) {
          await card.openTab(kind);
          await expect(card.runner(runners, kind === 'Exacta' ? 2 : 3)).toBeVisible();
        }
        return;
      }
      expect.soft((await card.listHeadings()).sort(), 'Markets').toEqual([...markets].sort());
      await card.openAll();
      const shown = await card.readPrices();
      for (const market of [...top, ...markets]) {
        const prices = shown.filter((price) => price.market === market);
        expect.soft(prices.length, `Prices of ${market}`).toBeGreaterThan(1);
        expect.soft(prices.filter(({ price }) => !(winOf(price) > 0))).toEqual([]);
      }
      const [, event] = await readFeed(page, network, server, id);
      const sent = new Set(event.markets.map((market) => market._id.split('_')[0]));
      const missing = codes.filter((code) => !sent.has(code)).map((code) => marketOf(code).name);
      expect.soft(missing, 'Agreed markets that the server does not send').toEqual([]);
    },
  );
}

test(
  'MKT_007: US sports show "away @ home", and Soccer shows "home vs away"',
  { tag: covers('MKT-AC02', 'positive', 'MKT-007') },
  async ({ page, game, card, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    for (const key of ['NFL', 'NHL', 'NBA', 'Soccer'] as const) {
      const id = await game.openGame(gameOf(key).tile);
      const feed = await readFeed(page, network, server, id);
      const time = await game.openEvent(2);
      const { t1, t2 } = feed.find((event) => shownTime(event.eventTimeDate) === time)!;
      const wanted = key === 'Soccer' ? `${t1} vs ${t2}` : `${t2} @ ${t1}`;
      await expect.soft(card.title, `${key}: ${t1} plays at home`).toHaveText(wanted, {
        ignoreCase: true,
        timeout: 8_000,
      });
    }
  },
);

test(
  'MKT_008: the prices on the card are the prices of the server',
  { tag: covers('MKT-AC02', 'positive', 'MKT-008') },
  async ({ page, game, card, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    for (const { key, tile, codes } of agreedGames) {
      await test.step(`Compare every price of ${key}`, async () => {
        const id = await game.openGame(tile);
        const feed = await readFeed(page, network, server, id);
        const time = await game.openEvent(2);
        const event = feed.find((item) => shownTime(item.eventTimeDate) === time)!;
        await expect(card.prices.first().or(card.headings.first()).first()).toBeVisible();
        await card.openAll();
        // American odds are rounded, so each shown price needs a price of the server close to it.
        const sent = event.markets
          .filter((market) => codes.includes(market._id.split('_')[0]))
          .map((market) => Number(market.price) - 1);
        const wrong = (await card.readPrices()).filter(({ price }) => {
          const win = /^\d+$/.test(price) ? Number(price) - 1 : winOf(price);
          return !sent.some((other) => Math.abs(other - win) <= Math.max(0.011, other * 0.01));
        });
        expect.soft(wrong, `${key}: prices that the server did not send`).toEqual([]);
      });
    }
  },
);

test(
  'MKT_009: every price has the right shape in every odds format',
  { tag: slow(covers('MKT-AC02', 'negative', 'MKT-009')) },
  async ({ game, card, help, launchUrl }) => {
    test.setTimeout(420_000);
    await game.launchAndReadConfig(launchUrl);
    const wrong: string[] = [];
    for (const format of oddsFormats) {
      await help.chooseOdds(format);
      for (const { key, tile } of agreedGames) {
        await game.openGame(tile);
        await game.openEvent(2);
        await expect(card.prices.first().or(card.headings.first()).first()).toBeVisible();
        await card.openAll();
        const shown = await card.readPrices();
        const bad = shown.filter(({ price }) => !hasFormat(price, format, singlePlayer.currency));
        for (const market of new Set(bad.map((price) => price.market))) {
          const examples = bad.filter((price) => price.market === market).map(({ price }) => price);
          wrong.push(`${key}, ${market}, ${format}: ${examples.slice(0, 3).join(' ')}`);
        }
      }
    }
    expect(wrong, 'Prices with a wrong shape').toEqual([]);
  },
);

test(
  'MKT_010: opposite selections have opposite lines',
  { tag: covers('MKT-AC02', 'positive', 'MKT-010') },
  async ({ game, card, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    for (const { key, tile } of agreedGames.filter(({ top }) => top.length)) {
      await game.openGame(tile);
      await game.openEvent(2);
      await expect(card.prices.first()).toBeVisible();
      const shown = await card.readPrices();
      const lines = (market: string) =>
        shown
          .filter((price) => price.market === market)
          .map(({ selection }) => Number(/[+-]?\d+(?:\.\d+)?$/.exec(selection)?.[0]));
      const [first, second] = lines('Spread');
      expect.soft(first + second, `${key}: Spread ${first} and ${second}`).toBe(0);
      const [over, under] = lines('Total Points');
      expect.soft(over, `${key}: Over and Under`).toBe(under);
    }
  },
);

test(
  'MKT_011: the card changes completely with the chosen event',
  { tag: covers('MKT-AC02', 'positive', 'MKT-011') },
  async ({ page, game, card, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const feed = await readFeed(page, network, server, await game.openGame(gameOf('NFL').tile));
    for (const index of [2, 4, 3]) {
      const time = await game.openEvent(index);
      const event = feed.find((item) => shownTime(item.eventTimeDate) === time)!;
      await expect(card.title).toContainText(event.t1!, { ignoreCase: true });
      await expect(card.title).toContainText(event.t2!, { ignoreCase: true });
      const line = event.markets.find((market) => market._id === '192_2')!.selection;
      await expect
        .poll(async () => (await card.readPrices())[0].selection, 'Team and line')
        .toBe(line.replace('Away', event.t2!));
    }
  },
);

test(
  'MKT_012: market headings open and close, and stay so for the next event',
  { tag: covers('MKT-AC02', 'positive', 'MKT-012') },
  async ({ game, card, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    await game.openEvent(2);
    const market = 'Winning Margin';
    await card.open(market);
    await expect((await card.pricesOf(market)).first()).toBeVisible();
    await card.toggle(market);
    await expect.poll(() => card.isOpen(market), 'Closed again').toBe(false);
    await card.open(market);
    await game.openEvent(3);
    await expect.poll(() => card.isOpen(market), 'Still open for the next event').toBe(true);
  },
);

test(
  'MKT_015: each runner has the same name, number and price in every tab',
  { tag: covers('MKT-AC03', 'positive', 'MKT-015') },
  async ({ page, game, card, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const feed = await readFeed(page, network, server, await game.openGame(gameOf('Horses').tile));
    const time = await game.openEvent(2);
    const { racerList } = feed.find((event) => shownTime(event.eventTimeDate) === time)!;
    const names = racerList!.map((runner) => runner.Name);
    await expect(card.prices.first()).toBeVisible();
    const shown = await card.readPrices();
    for (const market of ['Win', 'Place', 'Show']) {
      const listed = shown.filter((price) => price.market === market);
      expect(
        listed.map(({ selection }) => selection),
        market,
      ).toEqual(names);
    }
    for (const kind of ['Exacta', 'Trifecta'] as const) {
      await card.openTab(kind);
      const rows = card.column.locator('tbody tr');
      await expect(rows).toHaveCount(names.length);
      expect(await rows.locator('h6').allInnerTexts(), kind).toEqual(names);
      expect(await rows.locator('h1').allInnerTexts(), `${kind}: numbers`).toEqual(
        racerList!.map((runner) => String(runner.Num)),
      );
    }
  },
);

const raceBets = [
  { id: 'MKT_016', kind: 'Exacta', runners: [3, 1] },
  { id: 'MKT_021', kind: 'Trifecta', runners: [2, 4, 5] },
] as const;
for (const { id, kind, runners } of raceBets) {
  test(
    `${id}: ${kind === 'Exacta' ? 'an' : 'a'} ${kind} is added only when all ${runners.length} runners are chosen`,
    { tag: covers('MKT-AC03', 'negative', 'MKT-016', 'PLC-011') },
    async ({ game, card, bets, launchUrl }) => {
      await game.launchAndReadConfig(launchUrl);
      await game.openGame(gameOf('Horses').tile);
      await game.openEvent(2);
      await card.openTab(kind);
      for (const [index, runner] of runners.entries()) {
        await expect(bets.boxes, `${index} runners chosen`).toHaveCount(0);
        await card.chooseRunner(runner, index + 1);
      }
      await expect(bets.boxes).toHaveCount(1);
      const [bet] = await bets.read();
      expect(bet.market).toBe(kind);
      const numbers = bet.selection.match(/\d+(?=\.)/g)!.map(Number);
      expect(numbers, 'Runners on the slip, in order').toEqual([...runners]);
    },
  );
}

test(
  'MKT_017: a runner cannot be first and second in one bet',
  { tag: covers('MKT-AC03', 'negative', 'MKT-017', 'MKT-018', 'MKT-019') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Horses').tile);
    await game.openEvent(2);
    await card.openTab('Exacta');
    await card.chooseRunner(1, 1);
    await card.chooseRunner(1, 2);
    await expect(bets.boxes, 'A bet with runner 1 twice').toHaveCount(0);
    expect(await card.countMarked(), 'Places of runner 1').toBeLessThan(2);
    await test.step('Choose Clear selections', () => card.clearRunners.click());
    await expect.poll(() => card.countMarked(), 'Chosen runners after Clear').toBe(0);
    await card.chooseRunner(2, 1);
    await expect.poll(() => card.countMarked()).toBe(1);
    await card.openTab('Trifecta');
    await expect.poll(() => card.countMarked(), 'Chosen runners in the other tab').toBe(0);
  },
);
