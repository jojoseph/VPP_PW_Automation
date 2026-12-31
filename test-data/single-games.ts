/**
 * The agreed games of Single Game Launch. The tests of every game read this list, so a new game
 * or market is added only here. The rules of the markets are in src/utils/settlement.ts.
 */
export interface AgreedGame {
  /** Short code for test names. */
  key: 'NFL' | 'NHL' | 'Soccer' | 'NBA' | 'Horses';
  /** Finds the tile. */
  tile: RegExp;
  /** Minutes between two events. */
  cycle: number;
  /** Shown at the top of a US sport. */
  top: string[];
  /** Headings on the event card. */
  markets: string[];
  /** Numbers of the markets in the event feed. */
  codes: string[];
}

export const agreedGames: AgreedGame[] = [
  {
    key: 'NFL',
    tile: /nfl/i,
    cycle: 3,
    top: ['Spread', 'Money Line', 'Total Points'],
    markets: [
      'Total Points O/U',
      'Money Line & Total Points Over/Under',
      'Spread & Total Points Over/Under',
      'Total Points Group',
      'Winning Margin',
    ],
    codes: ['192', '193', '194', '195', '196', '197', '198'],
  },
  {
    key: 'NHL',
    tile: /nhl/i,
    cycle: 3,
    top: ['Spread', 'Money Line', 'Total Points'],
    markets: [
      'Money Line',
      'Correct Score',
      'Winning Margin',
      'Total Points O/U',
      'First Period Money Line',
    ],
    codes: ['294', '295', '296', '298', '305', '323'],
  },
  {
    key: 'Soccer',
    tile: /soccer/i,
    cycle: 1,
    top: [],
    markets: [
      'Same Game Parlay',
      'Match Result',
      'Over/Under',
      'Both Teams to Score',
      'Correct Score',
      'Double Chance',
    ],
    codes: ['9', '10', '12', '15', '16', '25', '361'],
  },
  {
    key: 'NBA',
    tile: /nba/i,
    cycle: 3,
    top: ['Spread', 'Money Line', 'Total Points'],
    markets: [
      'Total Points O/U',
      'Spread & Total Points Over/Under',
      'Money Line & Total Points Over/Under',
      'Total Points Group',
      'Winning Margin',
    ],
    codes: ['140', '141', '142', '143', '149', '203', '204'],
  },
  { key: 'Horses', tile: /horse/i, cycle: 2, top: [], markets: [], codes: ['1', '2', '3'] },
];

export const gameOf = (key: AgreedGame['key']): AgreedGame =>
  agreedGames.find((game) => game.key === key)!;

/** Agreed times and limits. */
export const agreed = {
  /** Events are listed up to this many minutes ahead. */
  scheduleMinutes: 30,
  /** Betting closes this many seconds before the start. */
  noMoreBets: 5,
  maxSelections: 15,
  openSeconds: 10,
  changeSeconds: 3,
  betSeconds: 3,
  settleSeconds: 30,
  historyPage: 20,
  maxWinnings: 20_000,
};
