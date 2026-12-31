import { test, expect } from '../../../src/fixtures/test';
import { sum } from '../../../src/utils/bet-results';
import { covers, slow } from '../../../src/utils/covers';
import { readFeed, shownTime } from '../../../src/utils/event-feed';
import { hasFormat, isSameValue, oddsFormats, winOf } from '../../../src/utils/odds';
import { singlePlayer } from '../../../test-data/player';
import { agreedGames, gameOf } from '../../../test-data/single-games';

/** Stake x price of the server, rounded to cents. */
const payoutOf = (stake: number, price: string) => Math.round(stake * 100 * Number(price)) / 100;

test(
  'PAY_001: favourites and outsiders pay stake x the price of the server, for every stake',
  {
    tag: covers(
      'PAY-AC01',
      'positive',
      'PAY-001',
      'PAY-002',
      'PAY-003',
      'PAY-004',
      'PAY-006',
      'PJ-005',
    ),
  },
  async ({ page, game, card, bets, network, launchUrl }) => {
    test.setTimeout(300_000);
    const { server } = await game.launchAndReadConfig(launchUrl);
    const feed = await readFeed(page, network, server, await game.openGame(gameOf('Horses').tile));
    const time = await game.openEvent(3);
    const { markets } = feed.find((event) => shownTime(event.eventTimeDate) === time)!;
    // Win, Place and Show of the first and the last runners: from big favourites to outsiders.
    for (const place of [0, 1, 2, 3, 9, 30]) {
      const runner = Math.floor(place / 3) + 1;
      const id = `${(place % 3) + 1}_${runner}`;
      const { price } = markets.find((market) => market._id === id)!;
      await bets.add(card.prices.nth(place));
      for (const stake of [1, 1.5, 5, 10]) {
        await bets.type(String(stake));
        // The payout follows without leaving the box.
        await expect
          .poll(async () => (await bets.read())[0].payout, {
            message: `Payout of ${stake} at ${price}`,
            timeout: 5_000,
          })
          .toBe(payoutOf(stake, price));
        expect((await game.readTotals()).payout, 'Bottom of the slip').toBe(payoutOf(stake, price));
      }
      await bets.remove(0);
    }
  },
);

test(
  'PAY_005: the smallest and largest amounts are shown completely',
  { tag: covers('PAY-AC01', 'boundary', 'PAY-005') },
  async ({ game, card, bets, launchUrl }) => {
    const { config } = await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Horses').tile);
    await game.openEvent(2);
    await expect(card.prices.first()).toBeVisible();
    const largest = Number(config.maxStake) / 100;
    for (const place of [2, 33]) {
      await bets.add(card.prices.nth(place));
      for (const stake of [1, largest]) {
        await bets.type(String(stake));
        await bets.leave();
        // Bets with a high price have a lower limit, which the message of the box names.
        if (await bets.isWrong()) {
          const limit = /[\d,]+\.\d\d/.exec(await bets.readProblem())![0];
          await bets.type(limit.replaceAll(',', ''));
          await bets.leave();
        }
        const texts = await game.placeButton.locator('h5').allInnerTexts();
        expect(texts.length, `Amounts for a stake of ${stake}`).toBe(2);
        for (const text of texts) expect(text).toMatch(/\$(?:\d{1,3})(?:,\d{3})*\.\d{2}\b/);
      }
      await bets.remove(0);
    }
  },
);

test(
  'PAY_008: the sums at the bottom of the slip are right for several bets',
  { tag: covers('PAY-AC01', 'positive', 'PAY-008', 'PLC-002') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(3);
    // QA2 takes whole amounts only, so these are whole dollars (see STK_006).
    for (const [index, stake] of ['1', '2', '10'].entries()) await bets.type(stake, index);
    await bets.leave();
    const slip = await bets.read();
    expect(await game.readTotals()).toEqual({
      cost: 13,
      payout: sum(slip.map((bet) => bet.payout)),
    });
    await bets.type('5', 0);
    await bets.leave();
    expect((await game.readTotals()).cost, 'After a change').toBe(17);
  },
);

test(
  'OPT_006: one price has the same value in all three odds formats',
  { tag: slow(covers('OPT-AC01', 'positive', 'OPT-006', 'PJ-007')) },
  async ({ game, card, help, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    const shown: Record<string, string[]> = {};
    for (const format of oddsFormats) {
      await help.chooseOdds(format);
      shown[format] = [];
      for (const { key, tile } of agreedGames.filter((item) => item.key !== 'Soccer')) {
        await game.openGame(tile);
        // The event at the end of the list stays there for the whole test.
        const time = shown[key]?.[0] ?? (await game.listTimes())[7];
        shown[key] = [time];
        await game.openEvent((await game.listTimes()).indexOf(time));
        await expect
          .poll(async () => {
            const [first] = await card.readPrices();
            return hasFormat(first?.price ?? '', format, singlePlayer.currency);
          }, `Prices in ${format}`)
          .toBe(true);
        shown[format].push(...(await card.readPrices()).map(({ price }) => price));
      }
    }
    const [american, decimal, fractional] = oddsFormats.map((format) => shown[format]);
    expect(decimal.length, 'Number of prices').toBe(american.length);
    const wrong = decimal
      .map((price, index) => [price, american[index], fractional[index]])
      .filter(([price, ...others]) => others.some((other) => !isSameValue(price, other)))
      .map((prices) => `${prices.join(' = ')} (${winOf(prices[0]).toFixed(2)})`);
    expect(wrong, 'Prices that differ between the formats').toEqual([]);
  },
);
