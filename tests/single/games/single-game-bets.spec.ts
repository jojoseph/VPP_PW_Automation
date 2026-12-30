import { test, expect } from '../../../src/fixtures/test';
import type { NetworkRecorder } from '../../../src/utils/network-log';
import type { SingleGamePage } from '../../../src/pages/SingleGamePage';
import { expectedRules } from '../../../src/utils/game-rules';
import { showProblem } from '../../../src/utils/problem-picture';

const stake = 1;

test(
  'SINGLE_009: a placed bet is confirmed, listed and taken from the balance',
  { tag: ['@single', '@smoke', '@positive', '@AC-07'] },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    const before = await game.readBalance();
    await game.stake.fill(String(stake));
    await game.placeBet();
    await expect(game.placedMessage).toBeVisible();
    // The list can appear a moment after the confirmation.
    await expect.poll(() => game.readActiveBets(), 'My Active Bets').toContain(stake);
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - stake, 2);
  },
);

test(
  'SINGLE_010: a bet can be placed on every tile',
  { tag: ['@single', '@positive', '@AC-08'] },
  async ({ game, launchUrl }, testInfo) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    const bets: {
      game: string;
      subGame: string;
      placed: boolean;
      stakes: number[];
      note: string;
    }[] = [];
    for (const [index, { name }] of (await game.listTiles()).entries()) {
      const bet = { game: name, subGame: '', placed: false, stakes: [stake], note: '' };
      bets.push(bet);
      await test.step(`Bet on ${name}`, async () => {
        const { hasEvents } = await game.openTile(index);
        if (!hasEvents) {
          bet.note = 'Down: the server has no events';
          return;
        }
        try {
          await game.addBet();
          await game.stake.fill(String(stake));
          await game.placeBet();
          bet.placed = (await game.readBetAnswer()) === 'placed';
          if (!bet.placed) {
            bet.note = 'Failed: the game showed an error';
            await showProblem(game.errorBox, `${name}: the game showed an error`);
          } else await expect(game.placedMessage).toBeHidden();
        } catch (error) {
          bet.note = `Failed: ${(error as Error).message.split('\n')[0]}`;
          await showProblem(game.placedMessage, `${name}: the bet failed`);
        }
      });
      // The error box covers the game, so the other tiles cannot be used.
      if (await game.errorBox.isVisible()) break;
    }
    await testInfo.attach('bets', {
      body: JSON.stringify(bets),
      contentType: 'application/json',
    });
    expect(bets.filter((bet) => bet.note.startsWith('Failed'))).toEqual([]);
    expect(bets.some((bet) => bet.placed)).toBe(true);
  },
);

test(
  'SINGLE_011: the stake that the slip suggests is accepted',
  { tag: ['@single', '@positive', '@AC-09'] },
  async ({ game, launchUrl, network }) => {
    await game.launchAndReadConfig(launchUrl);
    const suggested = await game.addBet();
    await game.placeBet();
    const answer = await game.readBetAnswer();
    const [call] = network.log.calls.filter((item) => item.name === 'Place bet');
    expect(call.problems, `The slip suggests a stake of ${suggested}`).toEqual([]);
    expect(answer).toBe('placed');
  },
);

/**
 * Places the bets on the slip, waits for the result, and checks the balance and History. The
 * Results page of the Test Runner app shows the money of each bet.
 */
async function followMoney(game: SingleGamePage, { money }: NetworkRecorder, before: number) {
  const slip = await game.readSlip();
  const { cost, payout } = await game.readTotals();
  const sum = (amounts: (number | undefined)[]) =>
    amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);
  expect(payout, 'The payout at the bottom of the slip').toBeCloseTo(
    sum(slip.map((bet) => bet.amount)),
    2,
  );
  money.showSlip(slip);
  await game.placeBet();
  expect(await game.readBetAnswer()).toBe('placed');
  await expect
    .poll(() => game.readBalance(), 'The balance after the bet')
    .toBeCloseTo(before - cost, 2);
  await test.step('Wait until the event has ended and the bets are settled', () =>
    expect
      .poll(
        async () => {
          // Another session of the same player ends this one. Waiting longer does not help.
          if (await game.connectionLost.isVisible()) return 'lost';
          return money.open ? 'waiting' : 'settled';
        },
        { message: 'The result of the bets', timeout: 360_000, intervals: [1_000] },
      )
      .not.toBe('waiting'));
  await expect(
    game.connectionLost,
    'The game stopped. Is the player open somewhere else?',
  ).toBeHidden();
  const paid = sum(money.rows.map((bet) => bet.paid));
  await expect
    .poll(() => game.readBalance(), 'The balance after the result')
    .toBeCloseTo(before - cost + paid, 2);
  money.compareHistory(await game.readHistory());
  expect(
    money.finish().flatMap((bet) => bet.problems),
    'Problems with the money of the bets',
  ).toEqual([]);
  return { cost, bets: money.rows };
}

test(
  'SINGLE_012: the money of one bet is right from the slip to History',
  { tag: ['@single', '@positive', '@AC-15'] },
  async ({ game, network, launchUrl }) => {
    test.setTimeout(540_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openQuickGame();
    const before = await game.readBalance();
    await game.addBet();
    const usual = expectedRules().stakes.default;
    await game.enterStakes(usual.toFixed(2));
    const { cost, bets } = await followMoney(game, network, before);
    expect(cost).toBe(usual);
    expect(bets).toHaveLength(1);
  },
);

test(
  'SINGLE_013: of three bets on every result of a match, one is paid with the right amount',
  { tag: ['@single', '@positive', '@AC-16'] },
  async ({ game, network, launchUrl }) => {
    test.setTimeout(540_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openQuickGame();
    const before = await game.readBalance();
    await game.addBet();
    await game.addMoreBets(3);
    await game.enterStakes(stake.toFixed(2));
    const markets = new Set((await game.readSlip()).map((bet) => bet.market));
    test.skip(markets.size !== 1, 'The first three prices are not one market with three results');
    const { cost, bets } = await followMoney(game, network, before);
    expect(cost).toBe(3 * stake);
    expect(
      bets.map((bet) => bet.state).filter((state) => state === 'Won'),
      'Bets that won',
    ).toHaveLength(1);
  },
);
