import { test, expect } from '@playwright/test';
import { covers } from '../../src/utils/covers';
import { isInGroup, outcomeOf, type EventFacts } from '../../src/utils/settlement';

const outcome = (_id: string, selection: string, facts: EventFacts, components?: never[]) =>
  outcomeOf({ _id, selection, price: '2.0', components }, facts);

/** Final results that QA2 sent, with the selections that it paid. */
test('FRAMEWORK_031: bets are settled by the rule of their market', () => {
  const nfl = { fullTimeResult: '21-30' };
  expect(outcome('192_2', 'Away -3.5', nfl)).toBe('Won');
  expect(outcome('192_1', 'Home +3.5', nfl)).toBe('Lost');
  expect(outcome('192_1', 'Home +9', nfl)).toBe('Returned');
  expect(outcome('193_2', 'Over 44.5', nfl)).toBe('Won');
  expect(outcome('193_1', 'Under 51', nfl)).toBe('Returned');
  expect(outcome('195_8', 'Away 7-12', nfl)).toBe('Won');
  expect(outcome('195_2', 'Home 7-12', nfl)).toBe('Lost');
  expect(outcome('196_7', '51-55', nfl)).toBe('Won');
  expect(outcome('197_4', 'Away -3.5 and Over 44.5', nfl)).toBe('Won');
  expect(outcome('198_3', 'Away and Under 44.5', nfl)).toBe('Lost');

  const nhl = { correctScore: '3-4', firstPeriodWinner: 'H' };
  expect(outcome('298_30', 'Away 4-3', nhl)).toBe('Won');
  expect(outcome('298_10', 'Home 4-3', nhl)).toBe('Lost');
  expect(outcome('305_4', 'Away By 1 Goal', nhl)).toBe('Won');
  expect(outcome('305_6', 'Away By 3 Or More Goals', nhl)).toBe('Lost');
  expect(outcome('323_1', 'H', nhl)).toBe('Won');

  const soccer = { correctScore: '1-1', TotalGoals: '2', Saves: '0' };
  expect(outcome('9_861', 'DRAW', soccer)).toBe('Won');
  expect(outcome('9_860', 'WIN', soccer)).toBe('Lost');
  expect(outcome('12_862', 'HA', soccer)).toBe('Lost');
  expect(outcome('12_861', 'DA', soccer)).toBe('Won');
  expect(outcome('25_861', 'Both Score No', soccer)).toBe('Lost');
  const parts = [{ type: 'Goals', minValue: 2 }] as never[];
  expect(outcome('361_861', '', soccer, parts)).toBe('Won');
  expect(outcome('361_861', '', soccer, [{ type: 'Saves', minValue: 1 }] as never[])).toBe('Lost');

  const race = { competitors: [{ num: '1' }, { num: '8' }, { num: '7' }] };
  expect(outcome('1_8', 'Win', race)).toBe('Lost');
  expect(outcome('2_8', 'Place 2', race)).toBe('Won');
  expect(outcome('3_7', 'Place 3', race)).toBe('Won');
  expect(outcome('5_1-8', 'Exacta', race)).toBe('Won');
  expect(outcome('5_8-1', 'Exacta', race)).toBe('Lost');
  expect(outcome('6_1-8-7', 'Trifecta', race)).toBe('Won');
  expect(() => outcome('999_1', 'x', race)).toThrow('No rule for market');
  expect(() => outcome('192_1', 'Home +1', {})).toThrow('final score');
});

test('FRAMEWORK_032: groups of points have no gap and no overlap', () => {
  const groups = ['25 And Under', '26-30', '31-35', '36-40', '41-45', '46-50', '51-55', '56-60'];
  groups.push('61 And Over');
  for (let points = 0; points < 120; points++) {
    expect(
      groups.filter((group) => isInGroup(points, group)),
      `${points} points`,
    ).toHaveLength(1);
  }
  expect(isInGroup(180, 'Under 180')).toBe(false);
  expect(isInGroup(250, 'Over 249')).toBe(true);
});

test('FRAMEWORK_033: tags link a test to its criterion and cases', () => {
  expect(covers('SLP-AC01', 'positive', 'SLP-001', 'SLP-002')).toEqual([
    '@single',
    '@positive',
    '@SG-SLP-AC01',
    '@SG-SLP-001',
    '@SG-SLP-002',
  ]);
});
