import { test, expect } from '../../src/fixtures/test';
import { BetSlip } from '../../src/pages/BetSlip';
import type { GameLobbyPage } from '../../src/pages/GameLobbyPage';
import { offeredGames } from '../../src/utils/expected-games';
import type { NetworkRecorder } from '../../src/utils/network-log';
import { player } from '../../test-data/player';

interface PlaceBet {
  Bets: { Stake: number; Selection: { Channel: string; EventTime: number; MarketId: string }[] }[];
}

/** Puts one bet on the slip, and returns the ID of its sub game. */
async function prepareBet(lobby: GameLobbyPage, slip: BetSlip, url: URL): Promise<string> {
  const { config, server } = await lobby.launchAndReadLobby(url);
  await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  const racing = [...offeredGames(config.games)].filter(([, [sub]]) => sub.gameType === 'racing');
  const feeds = await lobby.readFeeds(
    server,
    racing.map(([, [sub]]) => sub.gameUid),
  );
  const game = racing.find(([, [sub]]) => feeds.get(sub.gameUid));
  expect(game, 'This test needs a running racing game').toBeDefined();
  await lobby.openGame(game![0]);
  await expect.poll(() => lobby.selectedGame()).toBe(game![0]);
  await slip.openEarliestEvent(3);
  await slip.addRandom(1);
  return game![1][0].gameUid;
}

const betCalls = (network: NetworkRecorder) =>
  network.log.calls.filter((call) => call.method.endsWith('PlaceBet'));

test(
  'API_008: a bet is sent with the right game, event and stake, and the server accepts it',
  { tag: ['@api', '@smoke', '@positive', '@AC-04'] },
  async ({ page, lobby, launchUrl, network }) => {
    const slip = new BetSlip(page);
    const id = await prepareBet(lobby, slip, launchUrl);
    const [stake] = await slip.setStakes();
    await slip.place();

    await expect.poll(() => betCalls(network)[0]?.response).toBeTruthy();
    const [call] = betCalls(network);
    const { Bets } = JSON.parse(call.request!) as PlaceBet;
    expect(Bets).toHaveLength(1);
    expect(Bets[0].Stake, 'Stake in pence').toBe(Math.round(stake * 100));
    expect(Bets[0].Selection[0].Channel).toBe(id);
    expect(Bets[0].Selection[0].MarketId).toBeTruthy();
    expect(Bets[0].Selection[0].EventTime, 'Event in the future').toBeGreaterThan(Date.now());
    expect(call.problems).toEqual([]);
    expect(call.response).toContain('"Balance"');
  },
);

test(
  'API_009: a stake outside the limits is never sent to the server',
  { tag: ['@api', '@negative', '@AC-04'] },
  async ({ page, lobby, launchUrl, network }) => {
    const slip = new BetSlip(page);
    await prepareBet(lobby, slip, launchUrl);
    await slip.setStakes('100.01');
    await slip.place();
    await expect(slip.alert).toBeVisible();
    expect(betCalls(network)).toEqual([]);
  },
);
