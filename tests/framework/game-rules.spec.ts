import { test, expect } from '@playwright/test';
import {
  compareRules,
  expectedRules,
  gameKey,
  impossibleValues,
  repeatedMarkets,
} from '../../src/utils/game-rules';
import { anyPrice, hasFormat, isSameValue } from '../../src/utils/odds';

const stakes = { min: 0.01, max: 100, default: 0.1, step: 0.01 };
const lists = {
  default: {
    stakes,
    games: [
      {
        name: 'Dogs',
        markets: [
          { name: 'Win', rtp: 85 },
          { name: 'Win', rtp: 90, max: 50 },
        ],
      },
    ],
  },
  dev: { stakes: { ...stakes, min: 1 }, games: [] },
};
const rules = expectedRules('qa', lists, {});
const row = (market: string, ...values: string[]) => ({ market, values });

test('FRAMEWORK_022: expected stakes depend on the environment, and Settings can replace them', () => {
  expect(rules.stakes.min).toBe(0.01);
  expect(expectedRules('dev', lists, {}).stakes.min).toBe(1);
  expect(expectedRules('dev', lists, { SINGLE_MIN_STAKE: '2.5' }).stakes.min).toBe(2.5);
  expect(expectedRules('dev', lists, {}).stakes.step).toBe(0.01);
  expect(expectedRules('dev', lists, { SINGLE_STAKE_STEP: '1' }).stakes.step).toBe(1);
  expect(() => expectedRules('dev', lists, { SINGLE_MAX_STAKE: 'abc' })).toThrow('above 0');
});

test('FRAMEWORK_023: wrong, missing and extra markets are named', () => {
  const max = (...rows: ReturnType<typeof row>[]) =>
    compareRules([{ game: 'Virtual Dogs:', rows }], rules, ['City - DOGS'], 'max');
  const win = row('Win', '$0.01', '$100.00', '$0.10');
  expect(max(win, row('Win', '$0.01', '$50.00', '$0.10'))).toEqual([]);
  expect(max(win, win)).toEqual(['Dogs, Win (2): shows $100.00, expected 50']);
  expect(max(row('Show', '1', '2', '3'))).toEqual([
    'Dogs, Win: is missing',
    'Dogs, Win (2): is missing',
    'Dogs, Show: is not expected',
  ]);
  expect(compareRules([], rules, ['Cats'], 'rtp')).toEqual([
    'Cats: not in test-data/game-rules.json',
  ]);
  expect(gameKey('Football - V-Play Nfl')).toBe(gameKey('Virtual V-Play NFL'));
});

test('FRAMEWORK_024: impossible and repeated values are found', () => {
  const table = (...rows: ReturnType<typeof row>[]) => [{ game: 'Dogs', rows }];
  expect(
    impossibleValues(
      table(row('A', '$0.01', '$1.00', '$0.10'), row('B', '$2.00', '$1.00', '$1.00')),
      table(row('A', '85%'), row('B', ''), row('C', '101%')),
    ),
  ).toEqual(['Dogs, B: $2.00, $1.00, $1.00', 'Dogs, B: ', 'Dogs, C: 101%']);
  expect(repeatedMarkets(table(row('A', '1%'), row('A', '2%')))).toEqual(['Dogs, A: 2%']);
});

test('FRAMEWORK_025: odds are read and compared in every format', () => {
  for (const [american, decimal, fractional] of [
    ['-110', '$1.91', '10/11'],
    ['-188', '$1.53', '8/15'],
    ['+125', '$2.25', '5/4'],
  ]) {
    expect(isSameValue(american, decimal), decimal).toBe(true);
    expect(isSameValue(american, fractional), fractional).toBe(true);
    expect(hasFormat(american, 'AMERICAN', 'USD')).toBe(true);
    expect(hasFormat(decimal, 'DECIMAL', 'USD')).toBe(true);
  }
  expect(isSameValue('-110', '2.10')).toBe(false);
  // Decimal odds have the sign of the currency that was passed.
  expect(hasFormat('£1.91', 'DECIMAL', 'GBP')).toBe(true);
  expect(hasFormat('$1.91', 'DECIMAL', 'GBP')).toBe(false);
  expect(hasFormat('1.91', 'DECIMAL', 'USD')).toBe(false);
  expect(hasFormat('-110', 'DECIMAL', 'USD')).toBe(false);
  expect('$1.91').toMatch(anyPrice);
  expect('Jets +3.5').not.toMatch(anyPrice);
});
