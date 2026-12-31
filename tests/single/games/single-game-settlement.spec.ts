import { test, expect } from '../../../src/fixtures/test';
import type { SingleGameCard } from '../../../src/pages/SingleGameCard';
import type { SingleGameSlip } from '../../../src/pages/SingleGameSlip';
import { sum, waitForResults } from '../../../src/utils/bet-results';
import { covers, slow } from '../../../src/utils/covers';
import { readFeed } from '../../../src/utils/event-feed';
import { marketOf, outcomeOf } from '../../../src/utils/settlement';
import { agreed, gameOf, type AgreedGame } from '../../../test-data/single-games';

/**
 * One entry for each game. The test places the bets, waits for the final result, and settles
 * them itself with the rules in src/utils/settlement.ts. To test another market, add it here.
 */
interface SettlementCase {
  id: string;
  key: AgreedGame['key'];
  /** Heading of the market, and how many of its prices to choose. */
  markets: Record<string, number>;
  /** Runners of Exacta and Trifecta bets, in order. */
  races?: { kind: 'Exacta' | 'Trifecta'; runners: number[] }[];
  /** Which event of the list. There must be time to choose all prices. */
  event: number;
  cases: string[];
}
const settlements: SettlementCase[] = [
  {
    id: 'SET_014',
    key: 'NFL',
    event: 2,
    markets: {
      Spread: 2,
      'Money Line': 2,
      'Total Points O/U': 2,
      'Money Line & Total Points Over/Under': 4,
      'Spread & Total Points Over/Under': 4,
      'Total Points Group': 9,
      'Winning Margin': 12,
    },
    cases: ['014', '015', '016', '017', '018', '019', '020'],
  },
  {
    id: 'SET_021',
    key: 'NHL',
    event: 2,
    markets: {
      Spread: 2,
      'Money Line': 2,
      'Correct Score': 12,
      'Winning Margin': 6,
      'Total Points O/U': 2,
      'First Period Money Line': 3,
    },
    cases: ['021', '022', '023', '024', '025', '026'],
  },
  {
    id: 'SET_027',
    key: 'Soccer',
    event: 4,
    markets: {
      'Same Game Parlay': 3,
      'Match Result': 3,
      'Over/Under': 4,
      'Both Teams to Score': 2,
      'Correct Score': 12,
      'Double Chance': 3,
    },
    cases: ['027', '028', '029', '030', '031', '032', '033'],
  },
  {
    id: 'SET_034',
    key: 'NBA',
    event: 2,
    markets: {
      Spread: 2,
      'Money Line': 2,
      'Total Points O/U': 2,
      'Money Line & Total Points Over/Under': 4,
      'Spread & Total Points Over/Under': 4,
      'Total Points Group': 16,
      'Winning Margin': 14,
    },
    cases: ['034', '035', '036', '045', '037', '038', '039'],
  },
  {
    id: 'SET_040',
    key: 'Horses',
    event: 3,
    markets: { 'Win/Place/Show': 15 },
    races: [
      { kind: 'Exacta', runners: [1, 2] },
      { kind: 'Exacta', runners: [2, 1] },
      { kind: 'Trifecta', runners: [1, 2, 3] },
      { kind: 'Trifecta', runners: [1, 3, 2] },
      { kind: 'Trifecta', runners: [2, 1, 3] },
      { kind: 'Trifecta', runners: [2, 3, 1] },
      { kind: 'Trifecta', runners: [3, 1, 2] },
      { kind: 'Trifecta', runners: [3, 2, 1] },
    ],
    cases: ['040', '041', '042', '043', '044'],
  },
];

/** Chooses the bets of a case one after another. The slip is placed each time that it is full. */
async function chooseAll(
  { markets, races = [] }: SettlementCase,
  card: SingleGameCard,
  bets: SingleGameSlip,
  placeSlip: () => Promise<void>,
): Promise<number> {
  let total = 0;
  const choose = async (click: () => Promise<void>) => {
    const onSlip = await bets.boxes.count();
    await click();
    await expect(bets.boxes).toHaveCount(onSlip + 1);
    total++;
    if (onSlip + 1 === agreed.maxSelections) await placeSlip();
  };
  for (const [market, count] of Object.entries(markets)) {
    const isRace = market === 'Win/Place/Show';
    if (isRace) await expect(card.prices.first()).toBeVisible();
    const prices = isRace ? card.prices : await card.pricesOf(market);
    for (let index = 0; index < count; index++) await choose(() => card.choose(prices.nth(index)));
  }
  for (const { kind, runners } of races) {
    await card.openTab(kind);
    await choose(async () => {
      for (const [index, runner] of runners.entries()) await card.chooseRunner(runner, index + 1);
    });
  }
  if (await bets.boxes.count()) await placeSlip();
  return total;
}

for (const settlement of settlements) {
  const { id, key, event, cases } = settlement;
  test(
    `${id}: ${key} settles every market by its rule, and pays each winner once`,
    { tag: covers('SET-AC03', 'positive', 'PJ-010', ...cases.map((number) => `SET-${number}`)) },
    async ({ page, game, card, bets, network, launchUrl }) => {
      test.setTimeout(900_000);
      const { money } = network;
      const { server } = await game.launchAndReadConfig(launchUrl);
      const feed = await readFeed(page, network, server, await game.openGame(gameOf(key).tile));
      const before = await game.readBalance();
      await game.openEvent(event);
      const total = await chooseAll(settlement, card, bets, async () => {
        money.showSlip((await bets.read()).map((bet) => ({ ...bet, amount: bet.payout })));
        await game.enterStakes('1');
        money.showSlip((await bets.read()).map((bet) => ({ ...bet, amount: bet.payout })));
        await game.placeAndConfirm();
        await expect(game.placedMessage).toBeHidden();
        await bets.open();
      });
      expect(money.rows.filter((row) => row.state === 'Open')).toHaveLength(total);
      await waitForResults(game, money);

      const sent = feed.find((item) => String(item.eventId) === money.rows[0].eventId);
      expect(sent, 'The event in the feed').toBeTruthy();
      for (const code of new Set(money.rows.map((row) => row.marketId!.split('_')[0]))) {
        const rows = money.rows.filter((row) => row.marketId!.startsWith(`${code}_`));
        await test.step(`Check ${rows.length} bets on ${marketOf(code).name}`, () => {
          for (const row of rows) {
            // Exacta and Trifecta have no entry in the list of markets.
            const market = sent!.markets.find((item) => item._id === row.marketId) ?? {
              _id: row.marketId!,
              selection: row.selection,
              price: row.price,
            };
            expect
              .soft(
                row.state,
                `${marketOf(code).name}, ${market.selection}, ${resultOf(row.facts)}`,
              )
              .toBe(outcomeOf(market, row.facts ?? {}));
          }
        });
      }
      const paid = sum(money.rows.map((row) => row.paid));
      await expect
        .poll(() => game.readBalance(), 'The balance after the result')
        .toBeCloseTo(before - total + paid, 2);
      expect(money.finish().flatMap((row) => row.problems)).toEqual([]);
    },
  );
}
const resultOf = (facts: object = {}) =>
  Object.entries(facts)
    .slice(2, 5)
    .map(([name, value]) => `${name} ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(', ');

test(
  'SET_003: an empty list of active bets explains itself',
  { tag: slow(covers('SET-AC01', 'positive', 'SET-003', 'PJ-014')) },
  async ({ server, game, bets, launchUrl }) => {
    await test.step('Use a player without open bets (simulated by the test)', () =>
      server.change((message) => {
        const result = Object(message.result) as { OpenBets?: unknown[] };
        if (result.OpenBets) result.OpenBets = [];
      }));
    await game.launchAndReadConfig(launchUrl);
    await bets.openActive();
    await expect(bets.message('noActiveBets')).toBeVisible();
  },
);

test(
  'SET_005: an open bet is still there after the game is opened again, and then moves to History',
  { tag: slow(covers('SET-AC01', 'positive', 'SET-004', 'SET-005', 'HIS-001', 'HIS-005', 'PJ-011')) },
  async ({ game, bets, history, network, launchUrl }) => {
    test.setTimeout(480_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.addBet();
    await game.enterStakes('1');
    await game.placeAndConfirm();
    const { event, selection, price } = network.money.rows[0];
    await game.refresh();
    await bets.openActive();
    const listed = async () =>
      (await bets.readActive()).filter(
        (bet) =>
          bet.event.toLowerCase() === event.toLowerCase() &&
          bet.selection.toLowerCase() === selection.toLowerCase(),
      );
    await expect.poll(async () => (await listed()).length, 'After the refresh').toBe(1);
    const [active] = await listed();
    await waitForResults(game, network.money);
    await expect.poll(async () => (await listed()).length, 'Under My Active Bets').toBe(0);
    await history.open();
    const index = (await history.read()).findIndex(
      (bet) => bet.time === active.time && bet.selection.toLowerCase() === selection.toLowerCase(),
    );
    expect(index, `${selection} in the history`).toBeGreaterThanOrEqual(0);
    await history.toggle(index);
    const { paid, eventId } = network.money.rows[0];
    for (const text of [
      active.price,
      'Total Cost: $1.00',
      event,
      `ID: ${eventId}`,
      `$${paid!.toFixed(2)}`,
    ]) {
      await expect
        .poll(async () => (await history.readCard(index)).toLowerCase(), `Price ${price}`)
        .toContain(text.toLowerCase());
    }
  },
);

test(
  'SET_009: the balance does not give away the result before the video ends',
  { tag: slow(covers('SET-AC02', 'negative', 'SET-009', 'SET-011')) },
  async ({ game, card, bets, network, launchUrl }) => {
    test.setTimeout(480_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.openEvent(2);
    // One of the three results always wins.
    const prices = await card.pricesOf('Match Result');
    for (let index = 0; index < 3; index++) {
      await bets.add(prices.nth(index));
    }
    await game.enterStakes('1');
    await game.placeAndConfirm();
    const start = Date.parse(network.money.rows[0].time);
    const after = await game.readBalance();
    let changed = 0;
    await test.step('Watch the balance until it changes', () =>
      expect
        .poll(
          async () => {
            if ((await game.readBalance()) !== after) changed ||= Date.now();
            return changed;
          },
          { timeout: 360_000, intervals: [500] },
        )
        .toBeGreaterThan(0));
    const seconds = Math.round((changed - start) / 1_000);
    // A Soccer event runs for almost its whole minute.
    expect(seconds, 'Seconds from the start of the event to the payment').toBeGreaterThan(20);
    expect(seconds, 'Seconds from the start of the event to the payment').toBeLessThan(
      60 + agreed.settleSeconds,
    );
  },
);

test(
  'SET_010: a bet is settled when the player has left the game',
  { tag: slow(covers('SET-AC02', 'positive', 'SET-010')) },
  async ({ page, game, network, launchUrl }) => {
    test.setTimeout(480_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.addBet();
    await game.enterStakes('1');
    await game.placeAndConfirm();
    const [bet] = network.money.rows;
    const after = await game.readBalance();
    await test.step('Leave the game until the event is over', async () => {
      await page.goto('about:blank');
      const over = Date.parse(bet.time) + 90_000;
      await new Promise((done) => setTimeout(done, Math.max(0, over - Date.now())));
    });
    await test.step('Open the game again', async () => {
      await page.goBack();
      await expect(game.tiles.first()).toBeVisible();
    });
    await waitForResults(game, network.money, 30_000);
    expect(['Won', 'Lost']).toContain(bet.state);
    await expect.poll(() => game.readBalance()).toBeCloseTo(after + bet.paid!, 2);
  },
);

test(
  'SET_047: the sums of bets in three games are right from the slip to the last result',
  { tag: slow(covers('SET-AC04', 'positive', 'SET-047', 'BAL-001', 'HIS-003', 'PJ-008', 'PJ-009')) },
  async ({ game, card, bets, history, network, launchUrl }) => {
    test.setTimeout(900_000);
    const { money } = network;
    await game.launchAndReadConfig(launchUrl);
    const chosen: [AgreedGame['key'], string][] = [
      ['NFL', 'Money Line'],
      ['Soccer', 'Match Result'],
      ['NHL', 'Spread'],
    ];
    for (const [key, market] of chosen) {
      await game.openGame(gameOf(key).tile);
      await game.openEvent(2);
      await bets.add((await card.pricesOf(market)).first());
    }
    for (const [index, stake] of ['1.00', '2.00', '10.00'].entries()) await bets.type(stake, index);
    await bets.leave();
    const slip = await bets.read();
    expect(await game.readTotals()).toEqual({ cost: 13, payout: sum(slip.map((b) => b.payout)) });
    money.showSlip(slip.map((bet) => ({ ...bet, amount: bet.payout })));
    const before = await game.readBalance();
    await game.placeAndConfirm();
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - 13, 2);
    await waitForResults(game, money);
    const paid = sum(money.rows.map((row) => row.paid));
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - 13 + paid, 2);
    await history.open();
    const listed = await history.read();
    money.compareHistory(listed.map((bet) => ({ ...bet, amount: bet.won })));
    expect(money.finish().flatMap((row) => row.problems)).toEqual([]);
  },
);
