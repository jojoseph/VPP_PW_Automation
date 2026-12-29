export interface Player {
  id: string;
  currency: string;
  jurisdiction: string;
  balanceSymbol: string;
}

/** Defaults can be replaced with environment variables. See .env.example. */
export const player: Player = {
  id: process.env.PLAYER_ID || '123456',
  currency: process.env.PLAYER_CURRENCY || 'GBP',
  jurisdiction: process.env.PLAYER_JURISDICTION || 'GB',
  balanceSymbol: process.env.BALANCE_SYMBOL || '£',
};

/**
 * The game ends a player's session when the same player opens it again. So the second
 * browser needs its own player, which is added to the behaviour proxy if it is missing.
 */
export function playerFor(browserIndex: number): Player {
  return browserIndex ? { ...player, id: `${player.id}${browserIndex + 1}` } : player;
}
