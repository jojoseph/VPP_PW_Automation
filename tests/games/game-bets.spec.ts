import { test, expect } from '../../src/fixtures/test';
import { BetSlip } from '../../src/pages/BetSlip';
import type { GameLobbyPage } from '../../src/pages/GameLobbyPage';
import { offeredGames } from '../../src/utils/expected-games';
import { player } from '../../test-data/player';

async function openLobby(lobby: GameLobbyPage, url: URL) {
  const { config, server } = await lobby.launchAndReadLobby(url);
  await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  const offered = offeredGames(config.games);
  const ids = [...offered.values()].flat().map((sub) => sub.gameUid);
  return { offered, feeds: await lobby.readFeeds(server, ids) };
}

/** Opens a racing game, because its events have many prices. */
async function openRunningGame(lobby: GameLobbyPage, url: URL) {
  const { offered, feeds } = await openLobby(lobby, url);
  const game = [...offered].find(
    ([, [first]]) => first.gameType === 'racing' && feeds.get(first.gameUid),
  );
  expect(game, 'This test needs a running racing game').toBeDefined();
  await lobby.openGame(game![0]);
  await expect.poll(() => lobby.selectedGame()).toBe(game![0]);
}

/** Every stake must be under Open. Bets that were placed before may be there too. */
async function expectOpen(slip: BetSlip, stakes: number[]) {
  await expect(async () => {
    const open = await slip.readOpenBets();
    for (const stake of stakes) {
      const index = open.indexOf(stake);
      expect(index, `£${stake.toFixed(2)} should be under Open`).toBeGreaterThanOrEqual(0);
      open.splice(index, 1);
    }
  }).toPass({ timeout: 15_000 });
  await slip.showSlip();
}

async function placeAndConfirm(slip: BetSlip, stakes: number[]) {
  await slip.place();
  await expect(slip.stakes.or(slip.alert)).toHaveCount(0, { timeout: 20_000 });
  await expectOpen(slip, stakes);
}

test(
  'BET_001: bets can be placed in every running game and sub game',
  { tag: ['@games', '@smoke', '@positive', '@AC-01'] },
  async ({ page, lobby, launchUrl }, testInfo) => {
    test.setTimeout(600_000);
    const slip = new BetSlip(page);
    const { offered, feeds } = await openLobby(lobby, launchUrl);

    const bets: {
      game: string;
      subGame: string;
      placed: boolean;
      stakes: number[];
      note: string;
    }[] = [];
    for (const [category, subs] of offered) {
      for (const [index, sub] of subs.entries()) {
        const bet = { game: category, subGame: sub.gameName, placed: false, stakes: [], note: '' };
        const add = (changes: Partial<(typeof bets)[number]>) => bets.push({ ...bet, ...changes });
        if (!feeds.get(sub.gameUid)) {
          add({ note: 'Down: the server has no events' });
          continue;
        }
        await test.step(`Bet on ${category}: ${sub.gameName}`, async () => {
          let note = '';
          // An event can close while a bet is prepared. Then a later one is used.
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              await lobby.openGame(category);
              if (subs.length > 1 && !(await lobby.openSubGame(index, 10_000))) {
                note = 'Blocked: the sub game cannot be opened';
                break;
              }
              await slip.openEarliestEvent(attempt && attempt + 1);
              await slip.addRandom(2);
              const counted = await slip.showsCount();
              const stakes = await slip.setStakes();
              await placeAndConfirm(slip, stakes);
              return add({
                placed: true,
                stakes,
                note: counted ? '' : 'The slip did not show the number of bets',
              });
            } catch (error) {
              note = `Failed: ${(error as Error).message
                .replace(/\u001b\[\d+m/g, '')
                .split('\n')
                .slice(0, 3)
                .join(' ')}`;
              if (await slip.alert.count()) await slip.closeAlert().catch(() => undefined);
              await slip.showSlip().catch(() => undefined);
              if (await slip.stakes.count()) await slip.removeAll().catch(() => undefined);
            }
          }
          add({ note });
        });
        // One bad game must not stop the bets in the others.
        const crash = await lobby.findCrash();
        if (crash) bets.at(-1)!.note = `Failed: ${crash}`;
      }
    }
    await testInfo.attach('bets', { body: JSON.stringify(bets), contentType: 'application/json' });

    expect(bets.some((bet) => bet.placed)).toBe(true);
    const failed = bets.filter((bet) => bet.note.startsWith('Failed'));
    const names = failed.map((bet) => `${bet.game}, ${bet.subGame}: ${bet.note}`);
    expect(names, names.join('\n')).toEqual([]);
  },
);

test(
  'BET_002: a live event sends the player to the next event',
  { tag: ['@games', '@positive', '@AC-02'] },
  async ({ page, lobby, launchUrl }) => {
    test.setTimeout(300_000);
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);

    await expect(slip.closedMessage).toHaveText(
      /Current Event Live\s*Select From Future Events Above|No More Bets/i,
      { timeout: 150_000 },
    );
    await slip.openEarliestEvent(1);
    await slip.addRandom(1);
  },
);

test(
  'BET_003: a stake outside the limits is refused, then corrected',
  { tag: ['@games', '@negative', '@AC-03'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    await slip.openEarliestEvent(2);
    await slip.addRandom(1);

    for (const stake of ['0.05', '100.01']) {
      await slip.setStakes(stake);
      await slip.place();
      await expect(slip.alert).toContainText(/Min stake: \S*0\.10, Max stake: \S*100\.00/);
      await slip.closeAlert();
      await slip.expectCount(1);
    }
    await placeAndConfirm(slip, await slip.setStakes());
  },
);

test(
  'BET_004: a full slip refuses another bet',
  { tag: ['@games', '@negative', '@AC-04'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    await slip.openEarliestEvent(3);
    await slip.addRandom(15);

    await slip.openEarliestEvent(4);
    await slip.addAt(0);
    await expect(slip.alert).toContainText('The maximum number of bets on the slip');
    await slip.closeAlert();
    await slip.expectCount(15);

    await slip.removeAll();
    await expect(slip.stakes).toHaveCount(0);
    await slip.addRandom(1);
  },
);

test(
  'BET_005: removed bets are not placed',
  { tag: ['@games', '@negative', '@AC-05'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    const balance = await lobby.balance(player.balanceSymbol).innerText();
    await slip.openEarliestEvent(2);
    await slip.addRandom(2);
    await slip.setStakes();

    await slip.removeAll();
    await expect(slip.stakes).toHaveCount(0);
    await expect(lobby.balance(player.balanceSymbol)).toHaveText(balance);
  },
);

const readMoney = (text: string) => Number(text.replace(/[^\d.]/g, ''));

test(
  'BET_006: a placed bet moves to Open with its stake, and the balance falls by the stake',
  { tag: ['@games', '@positive', '@AC-06'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    const balance = lobby.balance(player.balanceSymbol);
    await slip.openEarliestEvent(3);
    await slip.addRandom(1);
    const before = readMoney(await balance.innerText());
    const [stake] = await slip.setStakes();

    await placeAndConfirm(slip, [stake]);
    await expect
      .poll(async () => readMoney(await balance.innerText()))
      .toBeCloseTo(before - stake, 2);
  },
);

test(
  'BET_007: the possible return matches the stake and the odds',
  { tag: ['@games', '@positive', '@AC-07'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    await slip.openEarliestEvent(3);
    await slip.addRandom(1);
    await slip.expectCount(1);
    const odds = await slip.readOdds();
    await slip.setStakes('10.00');

    await expect(slip.totalStake).toContainText('10.00');
    const expected = 10 * (1 + (odds > 0 ? odds / 100 : 100 / -odds));
    const shown = readMoney(await slip.totalReturns.innerText());
    // American odds are rounded, so the exact return can differ by a few pence.
    expect(Math.abs(shown - expected), `${shown} for odds ${odds}`).toBeLessThan(0.1);
    await slip.removeAll();
  },
);

test(
  'BET_008: the smallest stake of 0.10 is accepted',
  { tag: ['@games', '@positive', '@AC-03'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    await slip.openEarliestEvent(3);
    await slip.addRandom(1);
    await slip.expectCount(1);
    await placeAndConfirm(slip, await slip.setStakes('0.10'));
  },
);

test(
  'BET_009: clicking Place Bets twice places the bet once',
  { tag: ['@games', '@negative', '@AC-06'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    await slip.openEarliestEvent(4);
    await slip.addRandom(1); // The tabs appear with the first bet.
    const before = (await slip.readOpenBets()).length;
    await slip.showSlip();
    const stakes = await slip.setStakes('0.11');
    await slip.placeTwice();
    await expect(slip.stakes).toHaveCount(0, { timeout: 20_000 });
    await expectOpen(slip, stakes);
    await page.waitForTimeout(2_000); // Time for a second bet to appear.
    // Older bets may settle meanwhile, so there can be fewer.
    expect((await slip.readOpenBets()).length).toBeLessThanOrEqual(before + 1);
  },
);

for (const { id, title, stake } of [
  { id: 'BET_010', title: 'a bet without a stake is not placed', stake: '' },
  { id: 'BET_011', title: 'a stake with letters is not placed', stake: 'abc' },
]) {
  test(
    `${id}: ${title}`,
    { tag: ['@games', '@negative', '@AC-03'] },
    async ({ page, lobby, launchUrl }) => {
      const slip = new BetSlip(page);
      await openRunningGame(lobby, launchUrl);
      const balance = await lobby.balance(player.balanceSymbol).innerText();
      await slip.openEarliestEvent(3);
      await slip.addRandom(1);
      await slip.setStakes(stake);
      await slip.place();

      await page.waitForTimeout(3_000); // Time for a wrong bet to be placed.
      if (await slip.alert.count()) await slip.closeAlert();
      await slip.expectCount(1);
      await expect(lobby.balance(player.balanceSymbol)).toHaveText(balance);
    },
  );
}

test(
  'BET_012: a stake above the balance is not placed',
  { tag: ['@games', '@negative', '@AC-08'] },
  async ({ page, lobby, launchUrl }) => {
    const slip = new BetSlip(page);
    await openRunningGame(lobby, launchUrl);
    const balance = lobby.balance(player.balanceSymbol);
    test.skip(readMoney(await balance.innerText()) >= 100, 'The balance covers the highest stake');
    const before = await balance.innerText();
    await slip.openEarliestEvent(3);
    await slip.addRandom(1);
    await slip.setStakes('100.00');
    await slip.place();

    await expect.poll(() => slip.showsNoFunds(), { timeout: 15_000 }).toBe(true);
    await expect(balance).toHaveText(before);
    await slip.expectCount(1);
  },
);
