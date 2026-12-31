import { test, expect } from '../../../src/fixtures/test';
import type { ActiveBet } from '../../../src/pages/SingleGameSlip';
import { waitForResults } from '../../../src/utils/bet-results';
import { covers, slow } from '../../../src/utils/covers';
import { gameOf } from '../../../test-data/single-games';

const norm = (text: string) => text.toLowerCase().trim();

// SG-PJ, "Player journey and bet detail consistency", follows one slip from the bet slip, through My
// Active Bets, to History, and checks that a bet reads the same in each place. Most of that chain is
// already proven and is only tagged onto the tests that prove it, to avoid a second script:
//   PJ-001, PJ-002, PJ-006  -> PLC_006 (the slip and My Active Bets agree, and the slip totals add up)
//   PJ-004                  -> PLC_005 (single, combination and group markets keep their own details)
//   PJ-005                  -> PAY_001 (Potential Winnings equals stake x the decimal price)
//   PJ-007                  -> OPT_006 (the American price matches the decimal used)
//   PJ-008, PJ-009          -> SET_047 (the sums are right from the slip to the last result, to the cent)
//   PJ-010                  -> the SET-AC03 settlement tests (a losing bet pays nothing)
//   PJ-011                  -> SET_005 (a settled bet leaves My Active Bets and is in History once)
//   PJ-012                  -> SLP_013 (a closed event cannot be bet on)
//   PJ-013                  -> SLP_008 (an empty slip explains itself)
//   PJ-014                  -> SET_003 (no active bets explains itself)
// Only PJ-003 has no owner: that a settled bet reads the same in My Active Bets AND in History for a
// slip of several bets, and that History then shows the final score, which My Active Bets does not.
// PJ-015 (the loading state between events) is not automated; it is a cosmetic, timing-only state.

test(
  'PJ_003: a settled bet reads the same in My Active Bets and History, and History adds the score',
  { tag: slow(covers('PJ-AC01', 'positive', 'PJ-003')) },
  async ({ game, card, bets, history, network, launchUrl }) => {
    test.setTimeout(900_000);
    const { money } = network;
    await game.launchAndReadConfig(launchUrl);
    // Two bets on near events of two games, so both settle within the test.
    for (const [key, market] of [
      ['NFL', 'Money Line'],
      ['Soccer', 'Match Result'],
    ] as const) {
      await game.openGame(gameOf(key).tile);
      await game.openEvent(2);
      await bets.add((await card.pricesOf(market)).first());
    }
    for (const [index, stake] of ['1.00', '2.00'].entries()) await bets.type(stake, index);
    await bets.leave();
    const slip = await bets.read();
    await game.placeAndConfirm();
    await bets.openActive();

    // The shared player can carry other open bets, so a bet is matched by its selection, cost and
    // event, not by its position. The event disambiguates a leftover with the same selection.
    const mine = (active: ActiveBet[], bet: (typeof slip)[number]) =>
      active.filter(
        (item) =>
          norm(item.selection) === norm(bet.selection) &&
          item.cost === bet.stake &&
          item.event !== '' &&
          norm(bet.event).includes(norm(item.event)),
      );
    await expect
      .poll(async () => {
        const active = await bets.readActive();
        return slip.every((bet) => mine(active, bet).length >= 1);
      })
      .toBe(true);
    const active = await bets.readActive();
    // The first leg: My Active Bets shows the same market and price as the slip. The full slip-to-
    // active comparison is PLC_006; here it is only the start of the journey to History.
    for (const bet of slip) {
      const [same] = mine(active, bet);
      expect(same, `${bet.selection} in My Active Bets`).toMatchObject({
        market: bet.market,
        price: bet.price,
      });
    }

    await waitForResults(game, money);
    // Every settled bet has left My Active Bets.
    await expect
      .poll(async () => {
        const after = await bets.readActive();
        return slip.every((bet) => mine(after, bet).length === 0);
      })
      .toBe(true);

    await history.open();
    const listed = await history.read();
    for (const bet of slip) {
      const eventId = money.rows.find((row) => norm(row.selection) === norm(bet.selection))?.eventId ?? '';
      // My bets are the newest, so the first match of this selection and market in the newest-first
      // list is this test's own bet; the event id below confirms it.
      const index = listed.findIndex(
        (item) => norm(item.selection) === norm(bet.selection) && norm(item.market) === norm(bet.market),
      );
      expect(index, `${bet.selection} in History`).toBeGreaterThanOrEqual(0);
      await history.toggle(index);
      const text = (await history.readCard(index)).toLowerCase();
      // History shows the same price and the event id as before, and now the final score, which My
      // Active Bets does not. The score is digits in brackets or separated by a dash, e.g. "(35)".
      expect(text, `Price of ${bet.selection} in History`).toContain(bet.price.toLowerCase());
      expect(text, `Event id of ${bet.selection} in History`).toContain(`id: ${eventId}`.toLowerCase());
      expect(text, `Final score of ${bet.selection} in History`).toMatch(/\(\d+\)|\d+\s*[-–]\s*\d+/);
    }
  },
);
