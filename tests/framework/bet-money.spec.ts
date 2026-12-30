import { test, expect } from '@playwright/test';
import { BetMoney } from '../../src/utils/bet-money';

const bet = (id: string, stake: number, price: string, prize?: number, state = 'SETTLED') => ({
  Bets: [
    {
      Channel: 'VPP_Soccer3_V6',
      EventId: '7',
      EventTime: 0,
      Title: 'Reds vs Blues',
      State: prize === undefined ? 'PLACED' : state,
      Stake: stake,
      Prize: prize ?? 0,
      Market: { Id: `9_${id}`, Code: '9', Price: price },
      GameCycleId: `cycle-${id}`,
    },
  ],
});
const answer = (amount: number | string, open: object[] = [], recent: object[] = []) => ({
  playerUID: 'a',
  Balance: {
    Banks: { CREDIT: { Amount: amount, CurrencySymbol: '$', MinorCurrencyUnits: 2 } },
  },
  OpenBets: open,
  RecentBets: recent,
});
const sent = (...bets: [id: string, stake: number][]) => ({
  Bets: bets.map(([id, Stake]) => ({
    Selection: [
      {
        Channel: 'VPP_Soccer3_V6',
        EventId: 7,
        EventTime: 0,
        MarketId: `9_${id}`,
        OpaqueData: `{"fullLabel":"Team ${id}"}`,
      },
    ],
    Stake,
  })),
});

test('FRAMEWORK_028: the money of won and lost bets is followed, with older bets', () => {
  const money = new BetMoney();
  const old = (prize?: number) => bet('old', 500, '2.0', prize);
  money.read(answer(10_000, [old()]));
  money.showSlip([{ selection: 'Team 1', market: 'Match Result', amount: 3.6 }]);
  const placed = money.place(sent(['1', 100], ['2', 100]));
  placed(answer(9_800, [old(), bet('1', 100, '3.6'), bet('2', 100, '1.91')]));
  expect(money.open).toBe(2);
  // The older bet wins at the same moment.
  money.read(answer(11_160, [], [old(1_000), bet('1', 100, '3.6', 360), bet('2', 100, '1.91', 0)]));
  money.compareHistory([
    { selection: 'TEAM 2', market: 'Match Result', amount: 0 },
    { selection: 'Team 1', market: 'Match Result', amount: 3.6 },
  ]);
  const [won, lost] = money.finish();
  expect(won).toMatchObject({
    game: 'Soccer',
    event: 'Reds vs Blues',
    price: '3.60',
    payout: 3.6,
    shown: 3.6,
    before: 100,
    afterBet: 98,
    state: 'Won',
    paid: 3.6,
    afterResult: 111.6,
    history: 'Right',
    problems: [],
  });
  expect(lost).toMatchObject({ state: 'Lost', payout: 1.91, paid: 0, problems: [] });
});

test('FRAMEWORK_029: wrong payments, balances and history are named', () => {
  const start = () => {
    const money = new BetMoney();
    money.read(answer(10_000));
    money.place(sent(['1', 100]))(answer(9_900, [bet('1', 100, '3.6')]));
    return money;
  };
  const short = start();
  short.read(answer(10_250, [], [bet('1', 100, '3.6', 350)]));
  short.compareHistory([{ selection: 'Team 1', market: 'Match Result', amount: 3.6 }]);
  expect(short.finish()[0].problems).toEqual([
    'Paid 3.50, but stake x price is 3.60',
    'History shows 3.60 won, but 3.50 was paid',
  ]);

  const unpaid = start();
  unpaid.read(answer(9_900, [], [bet('1', 100, '3.6', 360)]));
  unpaid.compareHistory([]);
  expect(unpaid.finish()[0].problems).toEqual([
    'History does not show the bet',
    'The balance is 99.00, but it should be 102.60',
  ]);

  const late = start();
  late.read(answer(9_900, [], [bet('1', 100, '3.6', 360)]));
  // The server sends some amounts as text.
  late.read(answer('10260', [], [bet('1', 100, '3.6', 360)]));
  expect(late.finish()[0]).toMatchObject({ afterResult: 102.6, problems: [] });
});

test('FRAMEWORK_030: refused and returned bets are told apart', () => {
  const money = new BetMoney();
  money.read(answer(10_000));
  money.place(sent(['1', 100]))(undefined, { code: 1 });
  money.place(sent(['2', 100]))(answer(9_900, [bet('2', 100, '2.0')]));
  money.read(answer(10_000, [], [bet('2', 100, '2.0', 0, 'CANCELLED')]));
  expect(money.finish()).toMatchObject([
    { state: 'Not accepted', problems: [] },
    { state: 'Returned', paid: 1, afterResult: 100, problems: [] },
  ]);
});
