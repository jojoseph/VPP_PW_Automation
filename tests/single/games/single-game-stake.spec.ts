import { test, expect } from '../../../src/fixtures/test';
import type { SingleGamePage } from '../../../src/pages/SingleGamePage';
import { covers } from '../../../src/utils/covers';
import { phrase } from '../../../src/utils/language';
import { note } from '../../../src/utils/step';
import { expectedRules } from '../../../src/utils/game-rules';
import { agreed, gameOf } from '../../../test-data/single-games';

/** The stakes that the bottom button would send. 0 when it is not shown. */
const placeable = async (game: SingleGamePage) =>
  (await game.placeButton.isVisible()) ? (await game.readTotals()).cost : 0;

const words = (key: 'minStake' | 'maxStake' | 'maxPayout' | 'wholeStake', language: string) =>
  new RegExp(phrase('single', key, language), 'i');

test(
  'STK_001: the stake box has a label and the currency',
  { tag: covers('STK-AC01', 'positive', 'STK-001') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    const card = bets.boxes.first().locator('xpath=ancestor::div[.//h3][1]');
    await expect(card).toContainText(/stake|cost/i);
    await expect(card.locator('p').first(), 'The currency before the stake').toHaveText('$');
  },
);

/**
 * What a player types or pastes, and which stake may be placed then. Several values are fine if
 * more than one is clear to the player. 0 means that no bet can be placed.
 */
const entries = [
  { id: 'STK_003', how: 'type', about: 'whole amounts', type: 'positive' },
  { id: 'STK_005', how: 'paste', about: 'pasted text that is no amount', type: 'negative' },
  { id: 'STK_007', how: 'type', about: 'unusual ways to write a number', type: 'negative' },
] as const;
// QA2 takes whole amounts only, so a decimal cannot be placed and its cost is 0. STK_006 checks
// the message that a decimal shows.
const values: Record<string, [text: string, allowed: number[]][]> = {
  STK_003: [
    ['1', [1]],
    ['5', [5]],
    ['10', [10]],
    ['100', [100]],
  ],
  STK_005: [
    ['abc', [0]],
    ['10abc', [0, 10]],
    ['1,000', [0, 1, 1000]],
    [' 5 ', [0, 5]],
    ['<b>5</b>', [0, 5]],
  ],
  STK_007: [
    ['.5', [0]],
    ['5.', [0, 5]],
    ['007', [0, 7]],
    ['1..5', [0, 1]],
    ['1,5', [0, 1, 15]],
  ],
};
for (const { id, how, about, type } of entries) {
  test(
    `${id}: the stake box handles ${about}`,
    { tag: covers('STK-AC01', type, id.replace('_', '-')) },
    async ({ game, bets, launchUrl }) => {
      await game.launchAndReadConfig(launchUrl);
      for (const [text, allowed] of values[id]) {
        await game.addBet();
        await test.step(`Enter "${text}"`, async () => {
          if (how === 'paste') await bets.paste(text);
          else await bets.type(text);
          await bets.leave();
          const shown = (await bets.read())[0];
          const cost = await placeable(game);
          expect.soft(allowed, `"${text}" becomes a bet of ${cost}`).toContain(cost);
          if (cost) expect.soft(shown.stake, `The box and the button after "${text}"`).toBe(cost);
        });
        await game.clearSlip();
      }
    },
  );
}

test(
  'STK_006: a decimal stake is marked wrong and shows the whole-amount message',
  { tag: covers('STK-AC01', 'negative', 'STK-006') },
  async ({ game, bets, language, launchUrl }) => {
    const { stakes } = expectedRules();
    test.skip(stakes.step < 1, 'This environment allows amounts smaller than a whole unit.');
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    // Within the min and max, but not a whole step. These are the amounts tried in the recording.
    for (const text of ['1.23', '1.99', '10.01']) {
      await test.step(`Enter "${text}"`, async () => {
        await bets.type(text);
        await bets.leave();
        const wrong = await bets.isWrong();
        expect.soft(wrong, `"${text}" is marked as wrong`).toBe(true);
        if (wrong) {
          expect
            .soft(await bets.readProblem(), 'The message asks for a whole amount')
            .toMatch(words('wholeStake', language));
        }
        expect.soft(await placeable(game), `"${text}" cannot be placed`).toBe(0);
      });
    }
  },
);

test(
  'STK_008: a very long number does not break the box',
  { tag: covers('STK-AC01', 'boundary', 'STK-008') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('9'.repeat(20));
    await bets.leave();
    const texts = (await game.readTexts()).join(' ');
    expect(texts, 'A number such as 1e+20').not.toMatch(/\d(?:\.\d+)?e\+?\d|NaN|Infinity/);
    expect(await placeable(game), 'The bet cannot be placed').toBe(0);
    await expect(game.tiles.first()).toBeVisible();
  },
);

test(
  'STK_009: an empty stake box switches off Place bet',
  { tag: covers('STK-AC01', 'negative', 'STK-009', 'PLC-001', 'PAY-007') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('');
    await bets.leave();
    expect(await placeable(game), 'Total without a stake').toBe(0);
    const [bet] = await bets.read();
    expect(bet.payout, 'Payout without a stake').toBe(0);
    await bets.type('1');
    await bets.leave();
    await expect(game.placeButton).toBeEnabled();
    expect(await placeable(game)).toBe(1);
  },
);

test(
  'STK_010: the stake can be corrected in the middle',
  { tag: covers('STK-AC01', 'positive', 'STK-010') },
  async ({ game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await bets.type('2.50');
    const box = bets.boxes.first();
    await test.step('Delete ".50" and add 5', async () => {
      for (let count = 0; count < 3; count++) await box.press('Backspace');
      await box.pressSequentially('5');
    });
    await bets.leave();
    expect((await bets.read())[0].stake).toBe(25);
    expect(await placeable(game)).toBe(25);
  },
);

test(
  'STK_016: a stake below or above the limits shows a message that goes away after a correction',
  { tag: covers('STK-AC02', 'negative', 'STK-016') },
  async ({ game, bets, language, launchUrl }) => {
    const { stakes } = expectedRules();
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    const wrong = [
      { stake: stakes.min - 0.01, message: 'minStake' },
      { stake: stakes.max + 1, message: 'maxStake' },
    ] as const;
    for (const { stake, message } of wrong) {
      await bets.type(stake.toFixed(2));
      await bets.leave();
      const isWrong = await bets.isWrong();
      expect.soft(isWrong, `${stake} is marked as wrong`).toBe(true);
      if (isWrong) expect.soft(await bets.readProblem()).toMatch(words(message, language));
      expect.soft(await placeable(game), `Total Cost with ${stake}`).toBe(0);
      await bets.type(stakes.min.toFixed(2));
      await bets.leave();
      expect(await bets.isWrong(), 'Marked as wrong after the correction').toBe(false);
      expect(await placeable(game)).toBe(stakes.min);
    }
  },
);

test(
  'STK_017: a wrong stake among several bets is marked, and is not placed silently',
  { tag: covers('STK-AC02', 'negative', 'STK-017') },
  async ({ game, bets, launchUrl }) => {
    const { stakes } = expectedRules();
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.addMoreBets(3);
    for (const [index, stake] of [stakes.min, stakes.min - 0.01, stakes.max + 1].entries()) {
      await bets.type(stake.toFixed(2), index);
    }
    await bets.leave();
    const marks = await Promise.all([0, 1, 2].map((index) => bets.isWrong(index)));
    expect.soft(marks, 'Marked as wrong: valid, too low, too high').toEqual([false, true, true]);
    expect(await placeable(game), 'Only the valid stake is counted').toBe(stakes.min);
  },
);

test(
  'STK_018: a stake whose payout is above the largest payout is not accepted',
  { tag: covers('STK-AC02', 'boundary', 'STK-018') },
  async ({ game, card, bets, language, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Horses').tile);
    await game.openEvent(2);
    await bets.add((await card.prices.all()).at(-3)!); // The last runner to win.
    await bets.type('1');
    await bets.leave();
    const [{ payout }] = await bets.read();
    const largest = Math.min(Math.floor(agreed.maxWinnings / payout), expectedRules().stakes.max);
    await bets.type(String(largest));
    await bets.leave();
    if (await bets.isWrong()) await note(`The game says: ${await bets.readProblem()}`);
    expect
      .soft(await placeable(game), `Stake ${largest} at a payout of ${payout} for 1`)
      .toBe(largest);
    await bets.type(String(largest + 1));
    await bets.leave();
    expect(await placeable(game), `Stake ${largest + 1} is above the largest payout`).toBe(0);
    expect(await bets.readProblem(), 'The message names the limit').toMatch(
      words('maxPayout', language),
    );
  },
);
