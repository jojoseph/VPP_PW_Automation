import { test, expect } from '@playwright/test';
import lists from '../../test-data/expected-games.json' with { type: 'json' };
import {
  compareGames,
  expectedGames,
  listStatus,
  offeredGames,
  type ExpectedGame,
} from '../../src/utils/expected-games';

const backend = (id: string, category: string, order: number, state = 'ENABLED') => ({
  gameUid: id,
  gameName: id,
  displayOrder: order,
  state,
  gameCategoryDto: { categoryName: category, displayOrder: 1 },
});
const needed: ExpectedGame[] = [
  {
    category: 'Horses',
    tile: 'Horses',
    subGames: ['A', 'B'].map((id) => ({ id, name: id, label: id })),
  },
];

test('FRAMEWORK_011: missing and unneeded games are found', () => {
  const offered = offeredGames([
    backend('C', 'Horses', 2),
    backend('A', 'Horses', 1),
    backend('B', 'Horses', 3, 'DISABLED'),
  ]);
  expect(offered.get('Horses')!.map((sub) => sub.gameUid)).toEqual(['A', 'C']);
  expect(compareGames(needed, offered)).toEqual({
    missing: ['Horses: B'],
    unneeded: ['Horses: C'],
  });

  const status = listStatus(needed, offered, new Map([['A', 'down']]));
  expect(status.map(({ id, needed, state }) => [id, needed, state])).toEqual([
    ['A', true, 'down'],
    ['C', false, 'blocked'],
    ['B', true, 'missing'],
  ]);
});

test('FRAMEWORK_012: an environment can have its own list, and no sub game is listed twice', () => {
  expect(expectedGames('dev1', { default: needed, dev1: [] })).toEqual([]);
  expect(expectedGames('dev2', { default: needed })).toBe(needed);
  for (const [name, games] of Object.entries(lists)) {
    const ids = games.flatMap((game) => game.subGames.map((sub) => sub.id));
    expect(new Set(ids).size, name).toBe(ids.length);
  }
});
