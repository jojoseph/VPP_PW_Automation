export interface BackendGame {
  gameUid: string;
  gameName: string;
  gameType?: string;
  displayOrder: number;
  state: string;
  gameCategoryDto: { categoryName: string; displayOrder: number };
}

/** The parts of the lobby's configuration that tests use. */
export interface LobbyConfig {
  vppVersion?: string;
  games: BackendGame[];
  disabledGames?: BackendGame[] | null;
}

/** Converts the backend game list into the menu categories a player should see, in order. */
export function expectedMenu(games: Pick<BackendGame, 'state' | 'gameCategoryDto'>[]): string[] {
  const categories = games
    .filter((game) => game.state === 'ENABLED')
    .map((game) => game.gameCategoryDto)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((category) => category.categoryName);
  return [...new Set(categories)];
}
