import lists from '../../test-data/expected-games.json' with { type: 'json' };
import type { BackendGame } from './game-config';
import type { VideoKind } from './video';

export interface ExpectedGame {
  category: string;
  tile: string;
  subGames: { id: string; name: string; label: string }[];
}

export type GameState = 'running' | 'down' | 'blocked' | 'missing';

export interface GameStatus {
  id: string;
  game: string;
  subGame: string;
  needed: boolean;
  state: GameState;
  video?: VideoKind;
}

/** The needed games of an environment, or the default list. */
export function expectedGames(
  environment: string,
  all: Record<string, ExpectedGame[]> = lists,
): ExpectedGame[] {
  return Object.hasOwn(all, environment) ? all[environment] : all.default;
}

/** The sub games that the backend offers, in menu order, grouped by game. */
export function offeredGames(games: BackendGame[]): Map<string, BackendGame[]> {
  const sorted = games
    .filter((game) => game.state === 'ENABLED')
    .sort(
      (a, b) =>
        a.gameCategoryDto.displayOrder - b.gameCategoryDto.displayOrder ||
        a.displayOrder - b.displayOrder,
    );
  return Map.groupBy(sorted, (game) => game.gameCategoryDto.categoryName);
}

/** Names of needed games that are not offered, and of offered games that are not needed. */
export function compareGames(expected: ExpectedGame[], offered: Map<string, BackendGame[]>) {
  const needed = new Map(
    expected.flatMap((game) =>
      game.subGames.map((sub) => [sub.id, `${game.tile}: ${sub.name}`] as const),
    ),
  );
  const present = new Map(
    [...offered].flatMap(([category, subs]) =>
      subs.map((sub) => [sub.gameUid, `${category}: ${sub.gameName}`] as const),
    ),
  );
  return {
    missing: [...needed].filter(([id]) => !present.has(id)).map(([, name]) => name),
    unneeded: [...present].filter(([id]) => !needed.has(id)).map(([, name]) => name),
  };
}

/** Joins what was found on the screen with the list of needed games. */
export function listStatus(
  expected: ExpectedGame[],
  offered: Map<string, BackendGame[]>,
  states: Map<string, GameState>,
  videos: Map<string, VideoKind> = new Map(),
): GameStatus[] {
  const needed = new Set(expected.flatMap((game) => game.subGames.map((sub) => sub.id)));
  const tiles = new Map(expected.map((game) => [game.category, game.tile]));
  const found = [...offered].flatMap(([category, subs]) =>
    subs.map((sub) => ({
      id: sub.gameUid,
      game: tiles.get(category) ?? category,
      subGame: sub.gameName,
      needed: needed.has(sub.gameUid),
      state: states.get(sub.gameUid) ?? 'blocked',
      video: videos.get(sub.gameUid),
    })),
  );
  const present = new Set(found.map((item) => item.id));
  const missing = expected.flatMap((game) =>
    game.subGames
      .filter((sub) => !present.has(sub.id))
      .map((sub) => ({
        id: sub.id,
        game: game.tile,
        subGame: sub.name,
        needed: true,
        state: 'missing' as const,
      })),
  );
  return [...found, ...missing];
}
