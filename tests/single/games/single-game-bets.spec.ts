import { test, expect } from '../../../src/fixtures/test';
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
