import { test, expect } from '../../../src/fixtures/test';
import type { ActiveBet } from '../../../src/pages/SingleGameSlip';
import { sum } from '../../../src/utils/bet-results';
import { covers, slow } from '../../../src/utils/covers';
import { placeBet } from '../../../src/utils/game-server';
import { marketOf } from '../../../src/utils/settlement';
import { agreed, agreedGames, gameOf } from '../../../test-data/single-games';

const cents = (amount: number) => Math.round(amount * 100);

for (const { key, tile, top, markets, codes } of agreedGames) {
  const number = { NFL: '005', NHL: '030', Soccer: '031', NBA: '032', Horses: '033' }[key];
  test(
    `PLC_${number}: a bet is accepted in every market of ${key}`,
    { tag: covers('PLC-AC02', 'positive', 'PLC-005', 'PJ-004') },
    async ({ game, card, bets, network, launchUrl }) => {
      test.setTimeout(300_000);
      await game.launchAndReadConfig(launchUrl);
      await game.openGame(tile);
      await game.openEvent(4);
      if (key === 'Horses') {
        await expect(card.prices.first()).toBeVisible();
        for (const index of [0, 1, 2]) await bets.add(card.prices.nth(index));
        let total = 3;
        for (const kind of ['Exacta', 'Trifecta'] as const) {
          await card.openTab(kind);
          for (const place of kind === 'Exacta' ? [1, 2] : [1, 2, 3]) {
            await card.chooseRunner(place, place);
          }
          await expect(bets.boxes).toHaveCount(++total);
        }
      } else {
        // "Total Points" at the top shows the same bets as the market "Total Points O/U".
        const shown = new Set([...top.filter((name) => name !== 'Total Points'), ...markets]);
        for (const market of shown) {
          const prices = await card.pricesOf(market);
          // Over/Under in Soccer has two lines, 1.5 and 2.5.
          for (const index of key === 'Soccer' && market === 'Over/Under' ? [0, 2] : [0]) {
            await bets.add(prices.nth(index));
          }
        }
      }
      const slip = await bets.read();
      await game.enterStakes('1');
      const before = await game.readBalance();
      await game.placeAndConfirm();
      const { rows } = network.money;
      expect(rows.map((row) => row.state)).toEqual(slip.map(() => 'Open'));
      expect(new Set(rows.map((row) => row.selection.toLowerCase())).size).toBeGreaterThan(1);
      const wanted = key === 'Horses' ? [...codes, '5', '6'] : codes;
      const placed = new Set(rows.map((row) => row.marketId!.split('_')[0]));
      expect(
        wanted.filter((code) => !placed.has(code)).map((code) => marketOf(code).name),
        'Markets without a bet',
      ).toEqual([]);
      await expect.poll(() => game.readBalance()).toBeCloseTo(before - slip.length, 2);
    },
  );
}

test(
  'PLC_006: bets of two games are placed together, with their own stakes',
  {
    tag: covers(
      'PLC-AC02',
      'positive',
      'PLC-006',
      'PLC-018',
      'PLC-019',
      'SET-001',
      'SET-002',
      'PJ-001',
      'PJ-002',
      'PJ-006',
    ),
  },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    // The later event first, to see that the list is in the order of the events.
    for (const [index, key] of (['NFL', 'Soccer'] as const).entries()) {
      await game.openGame(gameOf(key).tile);
      await game.openEvent(4 - index);
      if (key === 'Soccer') await game.openLaterEvent();
      const at = 2 * index;
      await game.prices.nth(0).click();
      await expect(bets.boxes).toHaveCount(at + 1);
      await game.prices.nth(1).click();
      await expect(bets.boxes).toHaveCount(at + 2);
    }
    for (const index of [0, 1, 2, 3]) await bets.type(String(index + 1), index);
    await bets.leave();
    const [slip, totals] = [await bets.read(), await game.readTotals()];
    const before = await game.readBalance();
    await game.placeAndConfirm();
    await bets.openActive();
    // The player may carry other open bets, which can even settle during the test, so the total
    // count is not reliable. Each placed bet must appear once under My Active Bets with its own
    // details. A bet is found by its selection and stake.
    // The event is part of the match, so a leftover bet on an older event with the same selection
    // and stake is not mistaken for one of this test's bets.
    const mine = (active: ActiveBet[], bet: (typeof slip)[number]) =>
      active.filter(
        (item) =>
          item.selection.toLowerCase() === bet.selection.toLowerCase() &&
          item.cost === bet.stake &&
          item.event !== '' &&
          bet.event.toLowerCase().includes(item.event.toLowerCase()),
      );
    await expect
      .poll(async () => {
        const active = await bets.readActive();
        return slip.every((bet) => mine(active, bet).length >= 1);
      })
      .toBe(true);
    const active = await bets.readActive();
    for (const bet of slip) {
      // At least one match is enough: the player's own double-click uniqueness is PLC_009, and on a
      // shared wallet a leftover bet can land on a look-alike event, so a strict count is not safe.
      const [same] = mine(active, bet);
      expect(same, `${bet.selection} under My Active Bets`).toMatchObject({
        market: bet.market,
        price: bet.price,
        payout: bet.payout,
        win: sum([bet.payout, -bet.stake]),
      });
      expect(bet.event.toLowerCase()).toContain(same.event.toLowerCase());
      expect(bet.event).toContain(same.time);
    }
    expect(totals.cost).toBe(10);
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - 10, 2);
    // The bets placed in this test are listed, among any others, in the order of their event times.
    const myActive = active.filter((item) =>
      slip.some(
        (bet) =>
          bet.selection.toLowerCase() === item.selection.toLowerCase() && bet.stake === item.cost,
      ),
    );
    const times = myActive.map((bet) => Date.parse(bet.time.replace(/ (?=\d+:)/, ' 2026 ')));
    expect(times, 'The order of the events').toEqual([...times].sort((a, b) => a - b));
  },
);

test(
  'PLC_008: bets on five later events, and the same bet once more, are all accepted',
  { tag: covers('PLC-AC02', 'positive', 'PLC-008', 'PLC-009', 'PLC-021') },
  async ({ game, card, bets, network, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    for (const index of [2, 3, 4, 5, 6]) {
      await game.openEvent(index);
      await bets.add((await card.pricesOf('Money Line')).first());
    }
    await game.enterStakes('1');
    await game.placeAndConfirm();
    await bets.open();
    await game.openEvent(5);
    await bets.add((await card.pricesOf('Money Line')).first());
    await game.enterStakes('1');
    await game.placeAndConfirm();
    await expect.poll(() => network.money.rows.length).toBe(6);
    const { rows } = network.money;
    await expect.poll(() => rows.map((row) => row.state)).toEqual(Array(6).fill('Open'));
    expect(new Set(rows.map((row) => row.eventId)).size, 'Different events').toBe(5);
  },
);

test(
  'PLC_010: Super, Mega and Ultra of Same Game Parlay are accepted',
  { tag: covers('PLC-AC02', 'positive', 'PLC-010') },
  async ({ game, card, bets, network, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.openEvent(3);
    const prices = await card.pricesOf('Same Game Parlay');
    await expect(prices).toHaveCount(3);
    for (let index = 0; index < 3; index++) {
      await bets.add(prices.nth(index));
    }
    await game.enterStakes('1');
    await game.placeAndConfirm();
    const { rows } = network.money;
    expect(rows.map((row) => [row.state, row.marketId!.split('_')[0]])).toEqual(
      Array(3).fill(['Open', '361']),
    );
  },
);

test(
  'PLC_015: the slip cannot be changed while the bet is sent, and nothing is confirmed early',
  { tag: covers('PLC-AC03', 'negative', 'PLC-014', 'PLC-015', 'PLC-017') },
  async ({ server, game, bets, network, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('1');
    await bets.leave();
    server.hold(placeBet);
    await game.placeBet();
    await test.step('Click the button again and wait five seconds', async () => {
      await game.placeButton.click({ timeout: 2_000, force: true }).catch(() => undefined);
      await new Promise((done) => setTimeout(done, 5_000));
    });
    await expect(game.placedMessage, 'A confirmation before the answer').toBeHidden();
    await test.step('Try to change the stake to 9', async () => {
      await bets.boxes
        .first()
        .fill('9', { timeout: 2_000 })
        .catch(() => undefined);
    });
    server.release();
    await expect(game.placedMessage).toBeVisible();
    const sent = network.log.calls.filter((call) => call.name === 'Place bet');
    expect(sent, 'Bets that were sent').toHaveLength(1);
    expect(network.money.rows.map((row) => row.stake)).toEqual([1]);
  },
);

test(
  `PLC_016: 19 of 20 bets are confirmed within ${agreed.betSeconds} seconds`,
  { tag: slow(covers('PLC-AC03', 'positive', 'PLC-016', 'PLC-023', 'BAL-003')) },
  async ({ game, card, bets, launchUrl }) => {
    test.setTimeout(420_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Horses').tile);
    await game.openEvent(8);
    const before = await game.readBalance();
    const seconds: number[] = [];
    for (let count = 0; count < 20; count++) {
      await bets.add(card.prices.nth(count % 6));
      await game.enterStakes('1');
      const start = Date.now();
      await game.placeAndConfirm();
      seconds.push((Date.now() - start) / 1_000);
      await expect(game.placedMessage).toBeHidden();
    }
    // The 20 stakes of 1 are always debited, so the balance cannot be more than 20 below the start.
    // It may be higher than before - 20 when an older bet of this player pays out during the run, so
    // only the lower bound is checked here; PLC_006 checks the exact fall for a clean set of bets.
    expect(await game.readBalance()).toBeGreaterThanOrEqual(before - 20 - 0.001);
    const slow = seconds.filter((time) => time > agreed.betSeconds);
    expect(slow.length, `Slow confirmations in seconds: ${slow.join(', ')}`).toBeLessThan(2);
  },
);

test(
  'PLC_022: amounts of a placed bet are shown with the currency and two decimals',
  { tag: covers('PLC-AC04', 'positive', 'PLC-022', 'BAL-005') },
  async ({ page, game, bets, network, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(2);
    await bets.type('1', 0);
    // Whole-dollar stakes, because QA2's stake divisor refuses a part of a dollar such as 1.50 (that
    // divisor difference from the agreed stakes is reported separately). Two-decimal rendering is
    // still proven here: the costs show as 1.00 and 2.00, and the odds and payouts carry cents.
    await bets.type('2', 1);
    await bets.leave();
    await game.placeAndConfirm();
    const app = page.frameLocator('#appIframe');
    for (const text of ['$1.00', '$2.00']) {
      await expect(app.getByText(`Total Cost: ${text}`).first()).toBeVisible();
    }
    expect(network.money.rows.map((row) => cents(row.stake))).toEqual([100, 200]);
    const amounts = (await game.readTexts()).filter((text) => /\$\s?\d/.test(text));
    const wrong = amounts.filter((text) => !/\$\d{1,3}(?:,\d{3})*\.\d{2}(?!\d)/.test(text));
    expect(wrong, 'Amounts in another format').toEqual([]);
  },
);
