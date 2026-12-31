import lists from '../../test-data/game-rules.json' with { type: 'json' };

export interface Stakes {
  min: number;
  max: number;
  default: number;
  /** The smallest step between two stakes. 1 means whole amounts only, as on QA2. */
  step: number;
}
export interface ExpectedRules {
  stakes: Stakes;
  games: { name: string; markets: ({ name: string; rtp: number } & Partial<Stakes>)[] }[];
}
/** One table of the Help page. Values are as shown, such as "$0.01" or "85%". */
export interface RulesTable {
  game: string;
  rows: { market: string; values: string[] }[];
}
export type RuleValue = Exclude<keyof Stakes, 'step'> | 'rtp';

// The Help table shows min, max and default. The step is enforced in the slip, not listed here.
const columns: Record<'min' | 'max' | 'default', number> = { min: 0, max: 1, default: 2 };

/** The expected rules of an environment, or the default ones. Settings can replace the stakes. */
export function expectedRules(
  environment = process.env.TEST_ENV ?? '',
  all: Record<string, ExpectedRules> = lists,
  env: NodeJS.ProcessEnv = process.env,
): ExpectedRules {
  const rules = Object.hasOwn(all, environment) ? all[environment] : all.default;
  const read = (name: string, usual: number) => {
    const value = Number(env[name] || usual);
    if (!(value > 0)) throw new Error(`${name} must be an amount above 0.`);
    return value;
  };
  return {
    ...rules,
    stakes: {
      min: read('SINGLE_MIN_STAKE', rules.stakes.min),
      max: read('SINGLE_MAX_STAKE', rules.stakes.max),
      default: read('SINGLE_DEFAULT_STAKE', rules.stakes.default),
      step: read('SINGLE_STAKE_STEP', rules.stakes.step),
    },
  };
}

/** "Football - V-Play Nfl", "Virtual V-Play NFL" and "V-Play NFL:" are the same game. */
export const gameKey = (name: string): string =>
  name
    .split(' - ')
    .at(-1)!
    .replace(/^virtual /i, '')
    .replace(/:$/, '')
    .trim()
    .toLowerCase();

export const readValue = (text: string): number =>
  /\d/.test(text) ? Number(text.replace(/[^\d.]/g, '')) : NaN;

/** Numbers markets with the same name, so that each is compared with its own value. */
function numbered<T>(rows: T[], nameOf: (row: T) => string): Map<string, T> {
  const seen = new Map<string, number>();
  return new Map(
    rows.map((row) => {
      const name = nameOf(row);
      const count = (seen.get(name) ?? 0) + 1;
      seen.set(name, count);
      return [count > 1 ? `${name} (${count})` : name, row];
    }),
  );
}

/** Every difference between the shown and expected values of the loaded games, in words. */
export function compareRules(
  tables: RulesTable[],
  rules: ExpectedRules,
  loaded: string[],
  value: RuleValue,
): string[] {
  return loaded.flatMap((name) => {
    const expected = rules.games.find((game) => gameKey(game.name) === gameKey(name));
    const table = tables.find((item) => gameKey(item.game) === gameKey(name));
    if (!expected) return [`${name}: not in test-data/game-rules.json`];
    if (!table) return [`${expected.name}: has no table`];
    const shown = numbered(table.rows, (row) => row.market);
    const wanted = numbered(expected.markets, (market) => market.name);
    const problems = [...wanted].flatMap(([market, item]) => {
      const row = shown.get(market);
      if (!row) return [`${expected.name}, ${market}: is missing`];
      const text = row.values[value === 'rtp' ? 0 : columns[value]] ?? '';
      const right = value === 'rtp' ? item.rtp : (item[value] ?? rules.stakes[value]);
      if (readValue(text) === right) return [];
      return [`${expected.name}, ${market}: shows ${text || 'nothing'}, expected ${right}`];
    });
    const extra = [...shown.keys()].filter((market) => !wanted.has(market));
    return [...problems, ...extra.map((market) => `${expected.name}, ${market}: is not expected`)];
  });
}

/** Values that no market can have. */
export function impossibleValues(stakes: RulesTable[], rtp: RulesTable[]): string[] {
  const list = (tables: RulesTable[], isRight: (values: number[]) => boolean) =>
    tables.flatMap(({ game, rows }) =>
      rows
        .filter(({ market, values }) => !market || !isRight(values.map(readValue)))
        .map(({ market, values }) => `${game}, ${market || 'no name'}: ${values.join(', ')}`),
    );
  return [
    ...list(stakes, ([min, max, usual]) => min > 0 && min <= usual && usual <= max),
    ...list(rtp, ([percent]) => percent > 0 && percent <= 100),
  ];
}

export const repeatedMarkets = (tables: RulesTable[]): string[] =>
  tables.flatMap(({ game, rows }) =>
    rows
      .filter((row, index) => rows.findIndex((other) => other.market === row.market) !== index)
      .map((row) => `${game}, ${row.market}: ${row.values.join(', ')}`),
  );
