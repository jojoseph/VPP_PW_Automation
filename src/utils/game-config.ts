export interface BackendGame {
  state: string;
  gameCategoryDto: { categoryName: string; displayOrder: number };
}

/** Converts the backend game list into the menu categories a player should see, in order. */
export function expectedMenu(games: BackendGame[]): string[] {
  const categories = games
    .filter((game) => game.state === 'ENABLED')
    .map((game) => game.gameCategoryDto)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((category) => category.categoryName);
  return [...new Set(categories)];
}
