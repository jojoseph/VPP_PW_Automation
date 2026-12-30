export interface Player {
  id: string;
  currency: string;
  jurisdiction: string;
  balanceSymbol: string;
}

export interface SinglePlayer {
  id: string;
  currency: string;
  country: string;
}

/** The sign that the game shows before an amount, such as $ for USD. */
export function symbolOf(currency: string): string {
  const parts = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')!.value;
}

/** Defaults can be replaced with environment variables. See .env.example. */
export const player: Player = {
  id: process.env.PLAYER_ID || '123456',
  currency: process.env.PLAYER_CURRENCY || 'GBP',
  jurisdiction: process.env.PLAYER_JURISDICTION || 'GB',
  balanceSymbol: process.env.BALANCE_SYMBOL || '£',
};

export const singlePlayer: SinglePlayer = {
  id: process.env.SINGLE_PLAYER_ID || 'JoBet123',
  currency: process.env.SINGLE_CURRENCY || 'USD',
  country: process.env.SINGLE_COUNTRY || 'US',
};

/** What the wallet needs to create the launch URL of a single game. */
export const singleGame = {
  gameId: process.env.SINGLE_GAME_ID || 'VPP_Generic',
  operatorId: process.env.SINGLE_OPERATOR_ID || '177',
  device: process.env.SINGLE_DEVICE || 'desktop',
};

/**
 * The game ends a player's session when the same player opens it again. So each parallel
 * test needs its own player, which is added if it is missing.
 */
export function playerFor<T extends { id: string }>(base: T, index: number): T {
  return index ? { ...base, id: `${base.id}${index + 1}` } : base;
}
