import { test, expect } from '../../src/fixtures/test';
import type { GameLobbyPage } from '../../src/pages/GameLobbyPage';
import {
  compareGames,
  expectedGames,
  listStatus,
  offeredGames,
  type GameState,
} from '../../src/utils/expected-games';
import { requireEnv } from '../../src/utils/env';
import { readVideo, type VideoKind } from '../../src/utils/video';
import { player } from '../../test-data/player';

const needed = expectedGames(requireEnv('TEST_ENV'));

async function openLobby(lobby: GameLobbyPage, url: URL) {
  const { config, server } = await lobby.launchAndReadLobby(url);
  await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  await expect(lobby.gameTabs.first()).toBeVisible();
  return { config, server, offered: offeredGames(config.games) };
}

/** Two games whose sub games all have events: one to break, and one that must keep working. */
async function twoRunningGames(
  lobby: GameLobbyPage,
  { offered, server }: Awaited<ReturnType<typeof openLobby>>,
) {
  const ids = [...offered.values()].flat().map((sub) => sub.gameUid);
  const feeds = await lobby.readFeeds(server, ids);
  // The first game is already open, so its events are already loaded.
  const running = [...offered]
    .slice(1)
    .filter(([, subs]) => subs.every((sub) => feeds.get(sub.gameUid)))
    .map(([category]) => category);
  expect(running.length, 'This test needs two running games').toBeGreaterThan(1);
  return { broken: running[0], working: running[1] };
}

test(
  'MENU_001: every needed game and sub game is running',
  { tag: ['@games', '@smoke', '@positive', '@AC-01'] },
  async ({ page, lobby, launchUrl }, testInfo) => {
    test.setTimeout(450_000);
    const { offered, server } = await openLobby(lobby, launchUrl);
    const ids = [...offered.values()].flat().map((sub) => sub.gameUid);
    const feeds = await lobby.readFeeds(server, ids);

    const states = new Map<string, GameState>();
    const videos = new Map<string, VideoKind>();
    const games = [...offered];
    for (const [position, [category, subs]] of games.entries()) {
      for (const [index, sub] of subs.entries()) {
        await test.step(`Open ${category}: ${sub.gameName}`, async () => {
          const hasEvents = !!feeds.get(sub.gameUid);
          // A sub game that is down hides the tabs. Leaving the game and coming back shows them.
          if (index && !(await lobby.subGameTabs.count())) {
            await lobby.openGame(games[position ? 0 : 1][0]);
          }
          await lobby.openGame(category);
          const timeout = hasEvents ? 15_000 : 3_000;
          // Matchday has one sub game and hides its tabs between matches.
          const selected = subs.length === 1 || (await lobby.openSubGame(index, timeout));
          const opened = selected && (await lobby.showsEvents(sub.gameUid, timeout));
          states.set(sub.gameUid, opened ? 'running' : hasEvents ? 'blocked' : 'down');
          if (opened) videos.set(sub.gameUid, await readVideo(page, 5_000));
        });
      }
    }

    const status = listStatus(needed, offered, states, videos);
    await testInfo.attach('game-status', {
      body: JSON.stringify(status),
      contentType: 'application/json',
    });
    const problems = status
      .filter((item) => item.needed && item.state !== 'running')
      .map((item) => `${item.game}: ${item.subGame} is ${item.state}`);
    expect(problems, problems.join(', ')).toEqual([]);
  },
);

test(
  'MENU_002: every needed game and sub game is offered',
  { tag: ['@games', '@positive', '@AC-02'] },
  async ({ lobby, launchUrl }) => {
    const { offered } = await openLobby(lobby, launchUrl);

    expect(compareGames(needed, offered).missing, 'Needed but not offered').toEqual([]);
    const shown = (await lobby.listGames()).map((game) => game.category);
    expect(shown).toEqual(expect.arrayContaining(needed.map((game) => game.category)));
  },
);

test(
  'MENU_003: no game or sub game is offered that is not needed',
  { tag: ['@games', '@negative', '@AC-02'] },
  async ({ lobby, launchUrl }) => {
    const { offered } = await openLobby(lobby, launchUrl);

    expect(compareGames(needed, offered).unneeded, 'Offered but not needed').toEqual([]);
    const known = needed.map((game) => game.category);
    const shown = (await lobby.listGames()).map((game) => game.category);
    expect(shown.filter((category) => !known.includes(category))).toEqual([]);
  },
);

test(
  'MENU_004: disabled games are not in the menu',
  { tag: ['@games', '@negative', '@AC-02'] },
  async ({ lobby, launchUrl }) => {
    const { config, offered } = await openLobby(lobby, launchUrl);
    const disabled = config.disabledGames ?? [];
    test.skip(!disabled.length, 'The backend has no disabled games');

    const offeredIds = [...offered.values()].flat().map((sub) => sub.gameUid);
    expect(offeredIds.filter((id) => disabled.some((game) => game.gameUid === id))).toEqual([]);
    const categories = disabled.map((game) => game.gameCategoryDto.categoryName);
    const shown = (await lobby.listGames()).map((game) => game.category);
    for (const category of new Set(categories)) {
      expect(shown.includes(category), category).toBe(offered.has(category));
    }
  },
);

test(
  'MENU_005: opening every game and sub game does not crash the lobby',
  { tag: ['@games', '@positive', '@AC-03'] },
  async ({ lobby, launchUrl }) => {
    test.setTimeout(300_000);
    const { offered } = await openLobby(lobby, launchUrl);

    for (const [category, subs] of offered) {
      for (const [index, sub] of subs.entries()) {
        await test.step(`Open ${category}: ${sub.gameName}`, async () => {
          await lobby.openGame(category);
          await lobby.openSubGame(index, 3_000);
          expect(await lobby.findCrash(), `${category}: ${sub.gameName}`).toBe('');
        });
      }
    }
    expect(lobby.scriptErrors, 'Script errors').toEqual([]);
    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  },
);

test(
  'MENU_006: switching quickly between games does not crash the lobby',
  { tag: ['@games', '@negative', '@AC-03'] },
  async ({ lobby, launchUrl }) => {
    const { offered } = await openLobby(lobby, launchUrl);

    for (let round = 0; round < 2; round++) {
      for (const tab of await lobby.gameTabs.all()) await tab.click();
    }
    const [first] = offered.keys();
    await lobby.openGame(first);
    await expect.poll(() => lobby.selectedGame()).toBe(first);
    expect(await lobby.findCrash()).toBe('');
    expect(lobby.scriptErrors, 'Script errors').toEqual([]);
    await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  },
);

const faults = [
  {
    id: 'MENU_007',
    title: 'a game without events does not stop other games',
    answer: { status: 200, json: { eventDetails: null, lastResults: null } },
  },
  {
    id: 'MENU_008',
    title: 'a server error in one game does not stop other games',
    answer: { status: 500, body: '' },
  },
];

for (const { id, title, answer } of faults) {
  test(
    `${id}: ${title}`,
    { tag: ['@games', '@negative', '@AC-04'] },
    async ({ page, lobby, launchUrl }, testInfo) => {
      const opened = await openLobby(lobby, launchUrl);
      const { broken, working } = await twoRunningGames(lobby, opened);
      let answered = 0;
      for (const sub of opened.offered.get(broken)!) {
        await page.route(`**/bms-logic/channel/${sub.gameUid}/nextEvents/**`, (route) => {
          answered++;
          return route.fulfill(answer);
        });
      }

      await lobby.openGame(broken);
      await expect.poll(() => answered, 'The app should ask for the events').toBeGreaterThan(0);
      await expect(lobby.events).toHaveCount(0);

      await lobby.openGame(working);
      await expect.poll(() => lobby.selectedGame()).toBe(working);
      await expect(lobby.events.first().describe('the first event')).toBeVisible();
      expect(await lobby.findCrash()).toBe('');
      // The player does not see these, so they are recorded and do not fail the test.
      for (const description of lobby.scriptErrors) {
        testInfo.annotations.push({ type: 'script error', description });
      }
    },
  );
}
