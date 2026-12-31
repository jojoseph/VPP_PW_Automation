import { test, expect } from '../../../src/fixtures/test';
import type { SingleGamePage } from '../../../src/pages/SingleGamePage';
import { expectAnyVisible } from '../../../src/utils/any-visible';
import { covers } from '../../../src/utils/covers';
import { placeBet } from '../../../src/utils/game-server';
import { showProblem } from '../../../src/utils/problem-picture';
import { note } from '../../../src/utils/step';

const stake = 1;
const refusal = {
  code: -32000,
  message: 'BET_REFUSED',
  data: { description: 'Refused by a test' },
};
const technical = /exception|null|undefined|BET_REFUSED|-32000|<\/?\w+>/;

const prepareBet = async (game: SingleGamePage, launchUrl: URL) => {
  await game.launchAndReadConfig(launchUrl);
  await game.addBet();
  await game.enterStakes(String(stake));
  return game.readBalance();
};

test(
  'FAI_001: a refused bet is explained, and keeps the slip and the balance',
  { tag: covers('FAI-AC01', 'negative', 'FAI-001', 'FAI-002') },
  async ({ server, game, bets, launchUrl }) => {
    const before = await prepareBet(game, launchUrl);
    const slip = await bets.read();
    await test.step('Let the server refuse the bet (simulated by the test)', () =>
      server.refuse(placeBet, refusal));
    await game.placeBet();
    await expect(game.placedMessage).toBeHidden();
    await expectAnyVisible('A message for the player', [game.errorBox, bets.message('betRefused')]);
    expect((await game.readTexts()).filter((text) => technical.test(text))).toEqual([]);
    expect(await game.readBalance()).toBe(before);
    // A player must be able to try again without loading the game again.
    server.allow();
    await expect(
      game.errorBox,
      'A box that only offers to reload the game covers the slip',
    ).toBeHidden({ timeout: 5_000 });
    await bets.open();
    expect(await bets.read(), 'The slip after the refusal').toEqual(slip);
    await game.placeAndConfirm();
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - stake, 2);
  },
);

test(
  'FAI_003: a bet without a connection is not shown as placed, and can be placed once later',
  { tag: covers('FAI-AC01', 'negative', 'FAI-003', 'NET-001') },
  async ({ context, server, game, bets, network, launchUrl }) => {
    const before = await prepareBet(game, launchUrl);
    await test.step('Switch the network off', async () => {
      await context.setOffline(true);
      await server.cut();
    });
    await game.placeBet();
    await expect(game.placedMessage).toBeHidden();
    await expectAnyVisible(
      'A message about the connection',
      [game.connectionLost, game.errorBox, bets.message('betRefused')],
      30_000,
    );
    await test.step('Switch the network on, and open the game again', async () => {
      await context.setOffline(false);
      server.restore();
      await game.refresh();
    });
    await expect.poll(() => game.readBalance(), 'No stake was taken').toBe(before);
    expect(network.money.rows.filter((row) => row.state !== 'Not accepted')).toEqual([]);
    if (!(await bets.boxes.count())) await game.addBet();
    await game.enterStakes(String(stake));
    await game.placeAndConfirm();
    await expect.poll(() => game.readBalance()).toBeCloseTo(before - stake, 2);
  },
);

test(
  'FAI_004: when the connection is lost after Place bet, the true state is shown later',
  { tag: covers('FAI-AC01', 'negative', 'FAI-004', 'FAI-005') },
  async ({ server, game, bets, launchUrl }) => {
    const before = await prepareBet(game, launchUrl);
    const open = await bets.count(bets.activeTab);
    server.hold(placeBet);
    await game.placeBet();
    await test.step('End the connection before the answer arrives', async () => {
      await new Promise((done) => setTimeout(done, 2_000));
      await server.cut();
    });
    await expect(game.placedMessage, 'Success without an answer').toBeHidden();
    server.restore();
    await game.refresh();
    await expect
      .poll(async () => {
        const taken = Math.round((before - (await game.readBalance())) / stake);
        return taken === (await bets.count(bets.activeTab)) - open;
      }, 'The number of bets and the balance agree')
      .toBe(true);
  },
);

test(
  'FAI_006: a failed call of the events does not stop the game',
  { tag: covers('FAI-AC01', 'negative', 'FAI-006', 'NET-005') },
  async ({ page, game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    for (const status of [500, 502, 503]) {
      await test.step(`Let the events of the next tile answer once with ${status}`, async () => {
        await page.route(/\/channel\/[^/]+\/nextEvents/, (route) => route.fulfill({ status }), {
          times: 1,
        });
        const index = [500, 502, 503].indexOf(status) + 1;
        await game.tiles.nth(index).click();
        await expect(game.tiles.nth(index)).toHaveAttribute('data-selected', 'true');
        await expect(game.errorBox, `The game after ${status}`).toBeHidden();
      });
    }
    // The next events are asked for again, or when the player comes back.
    await game.openTile(0);
    await expect(game.events.first()).toBeVisible();
    await game.addBet();
  },
);

test(
  'FAI_012: one stake above the balance shows "Insufficient funds" and is not taken',
  { tag: covers('FAI-AC03', 'negative', 'FAI-012', 'FAI-014') },
  async ({ server, game, bets, network, launchUrl }) => {
    await test.step('Give the player a balance of $5.00 (simulated by the test)', () =>
      server.showBalance(500));
    await prepareBet(game, launchUrl);
    await expect.poll(() => game.readBalance()).toBe(5);
    // A whole amount above the $5.00 balance; QA2 takes whole amounts only (see STK_006).
    await game.enterStakes('6');
    if (await game.placeButton.isVisible()) await game.placeBet();
    // Known fault: the game accepts a single stake above the shown balance instead of refusing it.
    // It sends the bet to the server (which has the player's real funds) and confirms it. We keep
    // the correct assertions below so this stays a red finding, but picture the fault first.
    if (network.money.rows.length) {
      await note(`Bug: ${network.money.rows.length} bet(s) above the $5.00 balance were sent.`);
      await showProblem(game.placedMessage, 'A $6.00 bet was accepted on a shown balance of $5.00');
    }
    await expect(bets.message('insufficientFunds')).toBeVisible({ timeout: 10_000 });
    expect(network.money.rows, 'Bets that were sent').toEqual([]);
    await expect(bets.boxes, 'The bet stays on the slip').toHaveCount(1);
  },
);

test(
  'FAI_013: several stakes that are above the balance together are not taken',
  { tag: covers('FAI-AC03', 'negative', 'FAI-013') },
  async ({ server, game, bets, network, launchUrl }) => {
    await test.step('Give the player a balance of $5.00 (simulated by the test)', () =>
      server.showBalance(500));
    await prepareBet(game, launchUrl);
    await game.addMoreBets(2);
    await game.enterStakes('3');
    if (await game.placeButton.isVisible()) await game.placeBet();
    await expect(bets.message('insufficientFunds')).toBeVisible({ timeout: 10_000 });
    expect(network.money.rows, 'Bets that were sent').toEqual([]);
  },
);
