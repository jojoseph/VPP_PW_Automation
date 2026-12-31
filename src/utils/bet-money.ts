import { marketOf, type EventFacts } from './settlement';

/** What happened to the money of one bet, for the Results page of the Test Runner app. */
export interface MoneyRow {
  game: string;
  event: string;
  /** Start of the event. */
  time: string;
  market: string;
  selection: string;
  /** As the server uses it, such as 1.91. Empty when a bet was not accepted. */
  price: string;
  /** The sign of the currency. */
  symbol: string;
  stake: number;
  /** Stake x price, rounded to cents. */
  payout?: number;
  /** The payout that the slip showed, if the test read it. */
  shown?: number;
  before?: number;
  afterBet?: number;
  state: 'Open' | 'Won' | 'Lost' | 'Returned' | 'Not accepted';
  paid?: number;
  afterResult?: number;
  /** If the test read History. */
  history?: 'Right' | 'Wrong';
  problems: string[];
  /** Where the server keeps the bet, to compare it with the feed and the result. */
  eventId?: string;
  marketId?: string;
  /** What the server says about the finished event. */
  facts?: EventFacts;
}

/** A bet as the slip or History shows it. */
export interface ShownBet {
  selection: string;
  market: string;
  amount: number;
}

/** The server sends most amounts as numbers, but some as text, such as "201117". */
type Money = number | string;

interface ServerBet {
  Channel: string;
  EventId: string | number;
  EventTime: number;
  Title?: string;
  State?: string;
  Stake: Money;
  Prize?: Money;
  Market?: { Id: string; Code: string; Price: string };
  MarketId?: string;
  OpaqueData?: string;
  GameCycleId?: string;
  ResultMultiplier?: number;
  EventDetails?: EventFacts;
}
interface SentBet {
  Selection: Omit<ServerBet, 'Stake'>[];
  Stake: number;
}
interface ServerState {
  playerUID?: string;
  Balance?: {
    Banks: Record<string, { Amount: Money; CurrencySymbol?: string; MinorCurrencyUnits?: number }>;
  };
  OpenBets?: { Bets: ServerBet[] }[];
  RecentBets?: { Bets: ServerBet[] }[];
}

const gameName = (channel: string) =>
  channel
    .replace(/^VPP_/, '')
    .replace(/_V\d+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(\D)\d+$/, '$1')
    .replaceAll('_', ' ');

function selectionOf({ OpaqueData, MarketId, Market }: Partial<ServerBet>): string {
  try {
    const data = JSON.parse(OpaqueData ?? '{}') as {
      fullLabel?: string;
      selection?: string;
      racersInfo?: { num: number; racer: string }[];
    };
    const runners = data.racersInfo?.map(({ num, racer }) => `${num} ${racer}`).join(', ');
    const name = runners || data.fullLabel || data.selection;
    if (name) return name;
  } catch {
    // The name is only for reading.
  }
  return `Selection ${Market?.Id ?? MarketId}`;
}

const idOf = (bet: ServerBet) =>
  bet.GameCycleId || [bet.EventId, bet.Market?.Id, bet.OpaqueData].join(' ');
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Follows the money of every bet that a test places, from the messages of the server. It
 * calculates the balance itself: stakes go off, and prizes come on, also those of older bets.
 */
export class BetMoney {
  readonly rows: MoneyRow[] = [];
  private readonly mine = new Map<string, MoneyRow>();
  private readonly known = new Map<string, 'open' | 'closed'>();
  private player?: string;
  private expected?: number;
  private balance?: number;
  private units = 100;
  private symbol = '';
  private mismatch?: { text: string; rows: MoneyRow[] };
  private slip: ShownBet[] = [];

  /** Bets of this test whose result is not known yet. */
  get open(): number {
    return this.rows.filter(({ state }) => state === 'Open').length;
  }

  /** What the slip shows just before the bets are placed. */
  showSlip(bets: ShownBet[]): void {
    this.slip = [...bets];
  }

  /** Call this when PlaceBet is sent, and the result with its answer. */
  place(params: unknown): (answer: unknown, error?: unknown) => void {
    const { Bets = [] } = Object(params) as { Bets?: SentBet[] };
    const before = this.balance;
    const sent = Bets.map(({ Selection, Stake }) => {
      const [first] = Selection;
      const selection = Selection.map(selectionOf).join(' + ');
      const at = this.slip.findIndex((bet) => sameName(bet.selection, selection));
      const [shown] = at < 0 ? [] : this.slip.splice(at, 1);
      const code = String(first?.MarketId ?? '').split('_')[0];
      const row: MoneyRow = {
        game: gameName(first?.Channel ?? ''),
        event: '',
        time: first ? new Date(first.EventTime).toISOString() : '',
        market: shown?.market ?? marketOf(code)?.name ?? `Market ${code}`,
        selection,
        price: '',
        symbol: this.symbol,
        stake: Stake / this.units,
        shown: shown?.amount,
        before: before === undefined ? undefined : before / this.units,
        state: 'Not accepted',
        problems: [],
        eventId: String(first?.EventId ?? ''),
        marketId: first?.MarketId,
      };
      return { row, stake: Stake, key: `${first?.EventId} ${first?.MarketId}` };
    });
    this.rows.push(...sent.map(({ row }) => row));
    return (answer, error) => {
      // A refused bet can be what the test wants, so it is not a problem here.
      if (error || !answer) return;
      const state = answer as ServerState;
      const waiting = [...sent];
      for (const { Bets: legs } of state.OpenBets ?? []) {
        const [bet] = legs;
        if (!bet || this.known.has(idOf(bet))) continue;
        const index = waiting.findIndex(
          ({ key, stake }) =>
            key === `${bet.EventId} ${bet.Market?.Id}` && stake === Number(bet.Stake),
        );
        if (index < 0) continue;
        const [{ row, stake }] = waiting.splice(index, 1);
        row.state = 'Open';
        row.event = bet.Title ?? '';
        if (legs.length === 1 && bet.Market) {
          row.price = Number(bet.Market.Price).toFixed(2);
          // Without the small number, 1.005 would be rounded down.
          row.payout = Math.round(stake * Number(bet.Market.Price) + 1e-6) / this.units;
          if (row.shown !== undefined && row.shown !== row.payout) {
            row.problems.push(
              `The slip showed ${row.shown.toFixed(2)}, but stake x price is ${row.payout.toFixed(2)}`,
            );
          }
        }
        this.mine.set(idOf(bet), row);
      }
      for (const { row } of waiting) {
        row.problems.push('The server accepted the bet, but does not list it');
      }
      this.read(state);
      for (const { row } of sent) {
        if (row.state !== 'Not accepted') row.afterBet = this.balance! / this.units;
      }
    };
  }

  /** Reads any answer that holds the balance and the bets. */
  read(answer: unknown): void {
    const state = Object(answer) as ServerState;
    if (!state.Balance?.Banks) return;
    const banks = Object.values(state.Balance.Banks);
    const balance = banks.reduce((sum, bank) => sum + Number(bank.Amount), 0);
    this.units = 10 ** (banks[0]?.MinorCurrencyUnits ?? 2);
    this.symbol = banks[0]?.CurrencySymbol ?? '';
    const isFirst = this.expected === undefined || this.player !== state.playerUID;
    if (isFirst) this.known.clear();
    this.player = state.playerUID;

    let change = 0;
    let isKnown = true;
    const touched: MoneyRow[] = [];
    const visit = (bet: ServerBet, now: 'open' | 'closed') => {
      const id = idOf(bet);
      const was = this.known.get(id);
      if (was === now || was === 'closed') return;
      this.known.set(id, now);
      const row = this.mine.get(id);
      if (row) touched.push(row);
      if (!was) change -= Number(bet.Stake);
      if (now === 'open') return;
      const isSettled = bet.State === 'SETTLED';
      // It is not known how the server describes the money of a cancelled bet.
      if (!isSettled) isKnown = false;
      const prize = Number(bet.Prize ?? 0);
      change += prize;
      if (!row) return;
      row.state = !isSettled ? 'Returned' : prize ? 'Won' : 'Lost';
      row.paid = (isSettled ? prize : prize || Number(bet.Stake)) / this.units;
      row.afterResult = balance / this.units;
      row.facts = bet.EventDetails;
      const isPlain = (bet.ResultMultiplier ?? 1) === 1;
      if (row.state === 'Won' && row.payout !== undefined && isPlain && row.paid !== row.payout) {
        row.problems.push(
          `Paid ${row.paid.toFixed(2)}, but stake x price is ${row.payout.toFixed(2)}`,
        );
      }
    };
    for (const { Bets } of state.OpenBets ?? []) if (Bets[0]) visit(Bets[0], 'open');
    for (const { Bets } of state.RecentBets ?? []) if (Bets[0]) visit(Bets[0], 'closed');

    this.balance = balance;
    this.expected = isFirst || !isKnown ? balance : this.expected! + change;
    if (this.expected === balance) {
      // The payment came a moment after the result.
      if (this.mismatch) {
        for (const row of this.mismatch.rows) {
          if (row.afterResult !== undefined) row.afterResult = balance / this.units;
        }
      }
      this.mismatch = undefined;
    } else {
      const show = (amount: number) => (amount / this.units).toFixed(2);
      this.mismatch = {
        text: `The balance is ${show(balance)}, but it should be ${show(this.expected)}`,
        rows: [...new Set([...(this.mismatch?.rows ?? []), ...touched])],
      };
    }
  }

  /** Compares the bets of this test with those that History shows. */
  compareHistory(shown: ShownBet[]): void {
    const left = [...shown];
    for (const row of this.rows) {
      if (!['Won', 'Lost'].includes(row.state)) continue;
      const isSame = (bet: ShownBet) =>
        sameName(bet.selection, row.selection) && sameName(bet.market, row.market);
      const exact = left.findIndex((bet) => isSame(bet) && bet.amount === row.paid);
      row.history = exact < 0 ? 'Wrong' : 'Right';
      if (exact >= 0) left.splice(exact, 1);
      else {
        const other = left.find(isSame);
        row.problems.push(
          other
            ? `History shows ${other.amount.toFixed(2)} won, but ${row.paid!.toFixed(2)} was paid`
            : 'History does not show the bet',
        );
      }
    }
  }

  /** The finished list. A balance that is still wrong is a problem of the bets that changed it. */
  finish(): MoneyRow[] {
    for (const row of this.mismatch?.rows ?? []) row.problems.push(this.mismatch!.text);
    this.mismatch = undefined;
    return this.rows;
  }
}
