import { test, expect } from '@playwright/test';
import { expectedMenu } from '../../src/utils/game-config';

test('FRAMEWORK_005: the expected menu is sorted, grouped and skips disabled games', () => {
  const game = (categoryName: string, displayOrder: number, state = 'ENABLED') => ({
    state,
    gameCategoryDto: { categoryName, displayOrder },
  });

  expect(
    expectedMenu([
      game('Dogs', 2),
      game('Hidden', 3, 'DISABLED'),
      game('Horses', 1),
      game('Horses', 1),
    ]),
  ).toEqual(['Horses', 'Dogs']);
});
