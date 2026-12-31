/** What the server says about a finished event. Which parts are there depends on the game. */
export interface EventFacts {
  /** Home and away, such as 21-30. */
  fullTimeResult?: string;
  correctScore?: string;
  firstPeriodWinner?: string;
  TotalGoals?: string;
  ShotsOnTarget?: string;
  Saves?: string;
  Corners?: string;
  WoodWork?: string;
  HeadedGoals?: string;
  PenaltiesAwarded?: string;
  /** The first three runners, in their order. */
  competitors?: { num: string }[];
}

/** A market in the event feed. The ID is its number and the number of the selection. */
export interface FeedMarket {
  _id: string;
  selection: string;
  price: string;
  components?: { type: string; minValue: number }[] | null;
}

type Outcome = 'Won' | 'Lost' | 'Returned';
type Rule = (selection: string, facts: Facts, bet: FeedMarket) => Outcome;
interface Facts {
  home: number;
  away: number;
  raw: EventFacts;
}

const when = (isWon: boolean): Outcome => (isWon ? 'Won' : 'Lost');
/** A result exactly on the line returns the stake. */
const compare = (value: number, line: number): Outcome =>
  value === line ? 'Returned' : when(value > line);
const sideOf = ({ home, away }: Facts) => (home === away ? 'draw' : home > away ? 'home' : 'away');

/** Such as "26-30", "25 And Under", "Under 180", "61 And Over", "Over 249" or "31+". */
export function isInGroup(value: number, group: string): boolean {
  const range = /(\d+)\s*-\s*(\d+)/.exec(group);
  if (range) return value >= Number(range[1]) && value <= Number(range[2]);
  const limit = Number(/\d+/.exec(group)?.[0] ?? Number.NaN);
  if (/and over|or more|\+/i.test(group)) return value >= limit;
  if (/and under/i.test(group)) return value <= limit;
  if (/over/i.test(group)) return value > limit;
  if (/under/i.test(group)) return value < limit;
  return value === limit;
}

const winner: Rule = (selection, facts) => {
  const names: Record<string, string> = { win: 'home', lose: 'away' };
  const side = selection.trim().toLowerCase();
  return when((names[side] ?? side) === sideOf(facts));
};
const spread: Rule = (selection, { home, away }) => {
  const line = Number(/[+-]\d+(?:\.\d+)?/.exec(selection)?.[0]);
  return /home/i.test(selection) ? compare(home + line, away) : compare(away + line, home);
};
const total: Rule = (selection, { home, away }) => {
  const line = Number(/\d+(?:\.\d+)?/.exec(selection)?.[0]);
  const sum = home + away;
  return /over/i.test(selection) ? compare(sum, line) : compare(line, sum);
};
const totalGroup: Rule = (selection, { home, away }) => when(isInGroup(home + away, selection));
const margin: Rule = (selection, facts) => {
  const [, side, group] = /^(home|away)\s+(.+)$/i.exec(selection)!;
  return when(
    side.toLowerCase() === sideOf(facts) && isInGroup(Math.abs(facts.home - facts.away), group),
  );
};
/** Both parts must win, such as "Home -3.5 and Under 44.5". */
const both =
  (first: Rule, second: Rule): Rule =>
  (selection, facts, bet) => {
    const [a, b] = selection.split(/ and /i);
    const parts = [first(a, facts, bet), second(b, facts, bet)];
    if (parts.includes('Lost')) return 'Lost';
    return parts.includes('Returned') ? 'Returned' : 'Won';
  };
/** Ice hockey names the winner first, such as "Away 3-2". */
const winnersScore: Rule = (selection, facts) => {
  const [, side, high, low] = /^(home|away)\s+(\d+)-(\d+)$/i.exec(selection)!;
  const [first, second] =
    side.toLowerCase() === 'home' ? [facts.home, facts.away] : [facts.away, facts.home];
  return when(first === Number(high) && second === Number(low));
};
const score: Rule = (selection, { home, away }) => when(selection.trim() === `${home}-${away}`);
const firstPeriod: Rule = (selection, { raw }) =>
  when(selection.trim() === raw.firstPeriodWinner?.trim());
const doubleChance: Rule = (selection, facts) =>
  when(selection.includes({ home: 'H', draw: 'D', away: 'A' }[sideOf(facts)]));
const bothScore: Rule = (selection, { home, away }) =>
  when(/yes/i.test(selection) === (home > 0 && away > 0));
const parlay: Rule = (_, { raw }, bet) => {
  const counts: Record<string, string | undefined> = {
    goal: raw.TotalGoals,
    sot: raw.ShotsOnTarget,
    save: raw.Saves,
    corner: raw.Corners,
    woodwork: raw.WoodWork,
    headedgoal: raw.HeadedGoals,
    penaltie: raw.PenaltiesAwarded,
    penaltiesawarded: raw.PenaltiesAwarded,
  };
  return when(
    (bet.components ?? []).every(({ type, minValue }) => {
      const count = counts[type.toLowerCase()] ?? counts[type.toLowerCase().replace(/s$/, '')];
      if (count === undefined) throw new Error(`The result does not name "${type}"`);
      return Number(count) >= minValue;
    }),
  );
};
const firstRunners =
  (places: number): Rule =>
  (_, { raw }, bet) =>
    when((raw.competitors ?? []).slice(0, places).some(({ num }) => num === bet._id.split('_')[1]));
/** The runners are the last part of the ID, such as 5_3-1. */
const inOrder: Rule = (_, { raw }, bet) => {
  const chosen = bet._id.split('_')[1].split('-');
  return when(chosen.every((num, index) => raw.competitors?.[index]?.num === num));
};

/** Every market by its number, as GAME RULES explain it. Add new markets here. */
export const markets: Record<string, { name: string; rule: Rule }> = {
  '192': { name: 'Spread', rule: spread },
  '193': { name: 'Total Points O/U', rule: total },
  '194': { name: 'Money Line', rule: winner },
  '195': { name: 'Winning Margin', rule: margin },
  '196': { name: 'Total Points Group', rule: totalGroup },
  '197': { name: 'Spread & Total Points', rule: both(spread, total) },
  '198': { name: 'Money Line & Total Points', rule: both(winner, total) },
  '294': { name: 'Money Line', rule: winner },
  '295': { name: 'Spread', rule: spread },
  '296': { name: 'Total Points O/U 5.5', rule: total },
  '297': { name: 'Total Points O/U 6.5', rule: total },
  '298': { name: 'Correct Score', rule: winnersScore },
  '305': { name: 'Winning Margin', rule: margin },
  '323': { name: 'First Period Money Line', rule: firstPeriod },
  '140': { name: 'Spread', rule: spread },
  '141': { name: 'Total Points O/U', rule: total },
  '142': { name: 'Money Line', rule: winner },
  '143': { name: 'Winning Margin', rule: margin },
  '149': { name: 'Total Points Group', rule: totalGroup },
  '203': { name: 'Money Line & Total Points', rule: both(winner, total) },
  '204': { name: 'Spread & Total Points', rule: both(spread, total) },
  '9': { name: 'Match Result', rule: winner },
  '10': { name: 'Correct Score', rule: score },
  '12': { name: 'Double Chance', rule: doubleChance },
  '15': { name: 'Over/Under 2.5', rule: total },
  '16': { name: 'Over/Under 1.5', rule: total },
  '25': { name: 'Both Teams to Score', rule: bothScore },
  '361': { name: 'Same Game Parlay', rule: parlay },
  '1': { name: 'Win', rule: firstRunners(1) },
  '2': { name: 'Place', rule: firstRunners(2) },
  '3': { name: 'Show', rule: firstRunners(3) },
  '5': { name: 'Exacta', rule: inOrder },
  '6': { name: 'Trifecta', rule: inOrder },
};

export const marketOf = (id: string) => markets[id.split('_')[0]];

/** What a bet must get by the rule of its market. It does not use what the server decided. */
export function outcomeOf(bet: FeedMarket, raw: EventFacts): Outcome {
  const market = marketOf(bet._id);
  if (!market) throw new Error(`No rule for market ${bet._id}. Add it to settlement.ts.`);
  const [home, away] = (raw.fullTimeResult ?? raw.correctScore ?? '').split('-').map(Number);
  if (!raw.competitors && (home === undefined || away === undefined)) {
    throw new Error('The server did not send the final score.');
  }
  return market.rule(bet.selection, { home, away, raw }, bet);
}
