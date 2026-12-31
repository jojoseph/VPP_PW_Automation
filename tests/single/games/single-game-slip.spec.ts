import { test, expect } from '../../../src/fixtures/test';
import { sum } from '../../../src/utils/bet-results';
import { covers, slow } from '../../../src/utils/covers';
import { agreed, gameOf } from '../../../test-data/single-games';

test(
  'SLP_001: a chosen price opens the slip with the same details, and is coloured',
  { tag: covers('SLP-AC01', 'positive', 'SLP-001', 'PAY-010') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    const time = await game.openEvent(2);
    await expect(card.prices.first()).toBeVisible();
    const [chosen] = await card.readPrices();
    const name = await card.title.innerText();
    expect(await card.isMarked(card.prices.first()), 'Coloured before').toBe(false);
    await bets.add(card.prices.first());
    const [bet] = await bets.read();
    expect(bet).toMatchObject({
      selection: chosen.selection,
      market: chosen.market,
      price: chosen.price,
    });
    expect(bet.event, 'Time of the event').toContain(time);
    expect(bet.event.toLowerCase(), 'Name of the event').toContain(name.toLowerCase());
    expect(await card.isMarked(card.prices.first()), 'Coloured after').toBe(true);
    // The event stays open behind the slip.
    expect(await game.chosenTime()).toBe(time);
  },
);

test(
  'SLP_002: the number on the slip counts the selections',
  { tag: covers('SLP-AC01', 'positive', 'SLP-002') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await expect.poll(() => bets.count()).toBe(1);
    for (const total of [2, 3]) {
      await game.addMoreBets(total);
      await expect.poll(() => bets.count()).toBe(total);
    }
    await bets.remove(0);
    await expect.poll(() => bets.count()).toBe(2);
  },
);

test(
  'SLP_003: selections of other markets, events and games are kept apart',
  { tag: covers('SLP-AC01', 'positive', 'SLP-003', 'SLP-004', 'SLP-012') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    const times = [await game.openEvent(2)];
    await bets.add((await card.pricesOf('Spread')).first());
    await bets.type('3');
    await bets.add((await card.pricesOf('Money Line')).first());
    times.push(times[0], await game.openEvent(3));
    await bets.add((await card.pricesOf('Spread')).first());
    await game.openGame(gameOf('Soccer').tile);
    times.push(await game.openEvent(3));
    await bets.add((await card.pricesOf('Match Result')).first());
    const slip = await bets.read();
    expect(slip.map((bet) => bet.market)).toEqual([
      'Spread',
      'Money Line',
      'Spread',
      'Match Result',
    ]);
    for (const [index, bet] of slip.entries()) expect(bet.event).toContain(times[index]);
    expect(slip[0].stake, 'The first stake after another game was chosen').toBe(3);
  },
);

test(
  'SLP_005: choosing the same price again removes it, and never doubles it',
  { tag: covers('SLP-AC01', 'negative', 'SLP-005') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    const price = card.prices.first();
    await card.choose(price);
    await expect(bets.boxes).toHaveCount(0);
    await expect.poll(() => card.isMarked(price), 'The price is coloured').toBe(false);
    await test.step('Click the price five times quickly', async () => {
      for (let count = 0; count < 5; count++) await price.click();
    });
    await expect
      .poll(async () => {
        const [listed, marked] = [await bets.boxes.count(), await card.isMarked(price)];
        return listed <= 1 && marked === (listed === 1);
      }, 'The slip and the colour of the price agree')
      .toBe(true);
  },
);

test(
  'SLP_006: Over and Under of one line are separate bets with their own stakes',
  { tag: covers('SLP-AC01', 'positive', 'SLP-006', 'STK-012') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    await game.openEvent(2);
    const prices = await card.pricesOf('Total Points O/U');
    await bets.add(prices.nth(0));
    await bets.add(prices.nth(1));
    await bets.type('1', 0);
    await bets.type('2', 1);
    await bets.leave();
    const slip = await bets.read();
    expect(slip.map((bet) => bet.selection.split(' ')[0]).sort()).toEqual(['Over', 'Under']);
    expect(slip.map((bet) => bet.stake)).toEqual([1, 2]);
    expect((await game.readTotals()).cost).toBe(3);
  },
);

test(
  `SLP_007: the slip takes ${agreed.maxSelections} selections and not one more`,
  { tag: covers('SLP-AC01', 'boundary', 'SLP-007') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Horses').tile);
    await game.addBet();
    await game.addMoreBets(agreed.maxSelections);
    await game.keepNotices();
    await expect(bets.message('slipFull')).toBeHidden();
    await card.choose(card.prices.nth(agreed.maxSelections));
    await expect(bets.message('slipFull')).toBeVisible();
    await expect(bets.boxes).toHaveCount(agreed.maxSelections);
  },
);

test(
  'SLP_008: an empty slip explains itself',
  { tag: covers('SLP-AC01', 'positive', 'SLP-008', 'PJ-013') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await bets.open();
    await expect(bets.message('slipEmpty')).toBeVisible();
    await expect(bets.boxes).toHaveCount(0);
    await expect(game.placeButton).toBeHidden();
  },
);

test(
  'SLP_009: one of three selections can be removed, and the sums follow',
  { tag: covers('SLP-AC02', 'positive', 'SLP-009') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(3);
    for (const index of [0, 1, 2]) await bets.type(String(index + 1), index);
    await bets.leave();
    const before = await bets.read();
    await bets.remove(1);
    const after = await bets.read();
    expect(after).toEqual([before[0], before[2]]);
    await expect
      .poll(() => game.readTotals())
      .toEqual({ cost: 4, payout: sum(after.map((bet) => bet.payout)) });
  },
);

test(
  'SLP_010: Remove all empties the slip, and no price stays coloured',
  { tag: covers('SLP-AC02', 'positive', 'SLP-010') },
  async ({ game, card, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(3);
    await game.clearSlip();
    await expect(bets.boxes).toHaveCount(0);
    await expect(game.placeButton).toBeHidden();
    await expect.poll(() => card.countMarked(), 'Coloured prices').toBe(0);
  },
);

test(
  'SLP_011: the slip can be made small and opened again without a loss',
  { tag: covers('SLP-AC02', 'positive', 'SLP-011', 'SLP-016') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('25');
    await bets.leave();
    const [before, time] = [await bets.read(), await game.chosenTime()];
    await bets.close();
    expect(await game.chosenTime(), 'The event behind the slip').toBe(time);
    await bets.open();
    await expect(bets.boxes).toHaveCount(1);
    expect(await bets.read()).toEqual(before);
  },
);

test(
  'SLP_013: a selection cannot be placed any more when its event has closed',
  { tag: slow(covers('SLP-AC02', 'negative', 'SLP-013', 'FAI-010', 'PJ-012')) },
  async ({ game, card, bets, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.openEvent(4);
    await bets.add((await card.pricesOf('Match Result')).first());
    await game.openEvent(2);
    await bets.add((await card.pricesOf('Match Result')).first());
    await game.enterStakes('1');
    const [later] = await bets.read();
    await expect.poll(async () => (await game.readTotals()).cost).toBe(2);
    await test.step('Wait until the first of the two events closes', () =>
      expect
        .poll(async () => (await game.readTotals()).cost, {
          message: 'Total Cost without the closed bet',
          timeout: 200_000,
          intervals: [1_000],
        })
        .toBe(1));
    expect((await game.readTotals()).payout).toBe(later.payout);
  },
);

for (const width of [320, 375, 768, 1440]) {
  test(
    `SLP_${{ 320: '017', 375: '018', 768: '019', 1440: '020' }[width]}: nothing on the slip is cut off at a width of ${width}`,
    { tag: covers('SLP-AC03', 'negative', 'SLP-017') },
    async ({ page, game, bets, launchUrl }) => {
      await test.step(`Make the window ${width} wide`, () =>
        page.setViewportSize({ width, height: 800 }));
      await game.launchAndReadConfig(launchUrl);
      await game.openGame(gameOf('NHL').tile);
      await game.addBet();
      await expect(bets.boxes.first()).toBeInViewport();
      await expect(game.placeButton).toBeInViewport();
      const cut = await bets.boxes.first().evaluate((box) => {
        let card = box.parentElement!;
        while (card.parentElement && !card.querySelector('h3')) card = card.parentElement;
        return [...card.querySelectorAll('h3, h6, span')]
          .filter(
            (item) =>
              item.scrollWidth > item.clientWidth + 1 &&
              item.clientWidth > 0 &&
              getComputedStyle(item).overflow !== 'visible',
          )
          .map((item) => item.textContent);
      });
      expect(cut, 'Texts that are cut off').toEqual([]);
    },
  );
}
