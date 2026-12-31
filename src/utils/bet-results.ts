import { expect } from '@playwright/test';
import type { SingleGamePage } from '../pages/SingleGamePage';
import type { BetMoney } from './bet-money';
import { step } from './step';

class Results {
  /** Another session of the same player ends this one. Waiting longer does not help then. */
  @step('Wait until the event has ended and the bets are settled')
  async wait(game: SingleGamePage, money: BetMoney, timeout: number): Promise<void> {
    await expect
      .poll(
        async () => {
          if (await game.connectionLost.isVisible()) return 'lost';
          return money.open ? 'waiting' : 'settled';
        },
        { message: 'The result of the bets', timeout, intervals: [1_000] },
      )
      .not.toBe('waiting');
    await expect(
      game.connectionLost,
      'The game stopped. Is the player open somewhere else?',
    ).toBeHidden();
  }
}

const results = new Results();

/** Waits for the result of every bet that the test placed. */
export const waitForResults = (
  game: SingleGamePage,
  money: BetMoney,
  timeout = 480_000,
): Promise<void> => results.wait(game, money, timeout);

export const sum = (amounts: (number | undefined)[]): number =>
  Math.round(amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0) * 100) / 100;
