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
