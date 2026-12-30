import { test, expect } from '../../src/fixtures/test';
import { showProblem } from '../../src/utils/problem-picture';
import type { GameLobbyPage } from '../../src/pages/GameLobbyPage';
import { expectedGames, offeredGames } from '../../src/utils/expected-games';
import { requireEnv } from '../../src/utils/env';
import { isEnglish, phrase } from '../../src/utils/language';
import { player } from '../../test-data/player';

const needed = expectedGames(requireEnv('TEST_ENV'));

async function openLobby(lobby: GameLobbyPage, url: URL) {
  const { config, server } = await lobby.launchAndReadLobby(url);
  await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  await expect(lobby.gameTabs.first()).toBeVisible();
  return { server, offered: offeredGames(config.games) };
}

test(
  'TILE_001: every tile has the agreed name',
  { tag: ['@games', '@smoke', '@positive', '@AC-01'] },
  async ({ lobby, launchUrl, language }) => {
    test.skip(!isEnglish(language), 'The agreed names are in English');
    await openLobby(lobby, launchUrl);

    const names = new Map(needed.map((game) => [game.category, game.tile]));
    const known = (await lobby.listGames()).filter((game) => names.has(game.category));
    expect(known.length).toBeGreaterThan(0);
    // Other names are shown for a second or two, until the lobby has loaded its wording.
    await expect(async () => {
      const tiles = (await lobby.listGames()).filter((game) => names.has(game.category));
      expect(tiles.map((tile) => tile.displayName)).toEqual(
        tiles.map((tile) => names.get(tile.category)),
      );
    }).toPass({ timeout: 15_000 });
  },
);

test(
  'TILE_002: every tile has an icon that loaded',
  { tag: ['@games', '@positive', '@AC-02'] },
  async ({ lobby, launchUrl }) => {
    await openLobby(lobby, launchUrl);

    await expect.poll(() => lobby.tilesWithoutIcon()).toEqual([]);
  },
);

test(
  'TILE_003: every tile shows LIVE, a countdown or no time',
  { tag: ['@games', '@positive', '@AC-02'] },
  async ({ lobby, launchUrl, language }) => {
    await openLobby(lobby, launchUrl);

    const live = phrase('multi', 'live', language);
    for (const tile of await lobby.gameTabs.all()) {
      await expect(tile).toContainText(new RegExp(`${live}|\\d{1,2}:\\d{2}|-- : --`, 'i'));
    }
  },
);

test(
  'TILE_004: every sub game has the agreed name',
  { tag: ['@games', '@positive', '@AC-03'] },
  async ({ lobby, launchUrl, language }, testInfo) => {
    test.skip(!isEnglish(language), 'The agreed names are in English');
    test.setTimeout(300_000);
    const { offered, server } = await openLobby(lobby, launchUrl);
    const labels = new Map(needed.flatMap((g) => g.subGames.map((sub) => [sub.id, sub.label])));
    const ids = [...offered.values()].flat().map((sub) => sub.gameUid);
    const feeds = await lobby.readFeeds(server, ids);

    const wrong: string[] = [];
    let checked = 0;
    for (const [category, subs] of offered) {
      // A game that opens with a sub game that is down shows no names. MENU_001 reports it.
      if (!feeds.get(subs[0].gameUid)) {
        const names = subs.map((sub) => sub.gameName).join(', ');
        testInfo.annotations.push({ type: 'not checked', description: `${category}: ${names}` });
        continue;
      }
      await lobby.openGame(category);
      if (subs.length > 1) {
        await expect(lobby.subGameTabs.first()).toBeVisible();
      } else {
        await expect(lobby.events.first().describe('the first event')).toBeVisible();
        // Matchday hides its tabs between matches.
        if (!(await lobby.subGameTabs.count())) {
          testInfo.annotations.push({ type: 'not checked', description: `${category}: no tabs` });
          continue;
        }
      }
      const shown = await lobby.listSubGames();
      // The selected match game shows its teams, so open another one to read its name.
      const other = subs.findIndex((sub, index) => index && feeds.get(sub.gameUid));
      if (other > 0 && (await lobby.openSubGame(other, 15_000))) {
        shown[0] = (await lobby.listSubGames())[0];
      }
      for (const [index, sub] of subs.entries()) {
        const label = labels.get(sub.gameUid);
        if (label === undefined) continue; // Not needed. MENU_003 reports it.
        checked++;
        const text = shown[index] ?? '';
        const fits = label ? text === label : /\S+\s*[@-]\s*\S+/.test(text);
        if (fits) continue;
        const problem = `${category}: "${text}" instead of "${label || 'two teams'}"`;
        wrong.push(problem);
        await showProblem(lobby.subGameTabs.nth(index), problem);
      }
    }
    expect(checked, 'At least one sub game should be shown').toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  },
);

test(
  'TILE_005: only the opened game is highlighted',
  { tag: ['@games', '@positive', '@AC-04'] },
  async ({ lobby, launchUrl }) => {
    const { offered } = await openLobby(lobby, launchUrl);

    for (const category of offered.keys()) {
      await lobby.openGame(category);
      // selectedGame() returns nothing when more than one tile is highlighted.
      await expect.poll(() => lobby.selectedGame()).toBe(category);
    }
  },
);

test(
  'TILE_006: no name is empty, repeated or technical',
  { tag: ['@games', '@negative', '@AC-05'] },
  async ({ lobby, launchUrl }) => {
    const { offered } = await openLobby(lobby, launchUrl);
    const technical = /^$|undefined|null|NaN|\[object|[_{}<>]/;

    const tiles = (await lobby.listGames()).map((game) => game.displayName);
    expect(tiles.filter((name) => technical.test(name))).toEqual([]);
    expect(new Set(tiles).size, tiles.join(', ')).toBe(tiles.length);

    for (const category of offered.keys()) {
      await lobby.openGame(category);
      await expect.poll(() => lobby.selectedGame()).toBe(category);
      const names = await lobby.listSubGames();
      expect(
        names.filter((name) => technical.test(name)),
        category,
      ).toEqual([]);
      expect(new Set(names).size, `${category}: ${names.join(', ')}`).toBe(names.length);
    }
  },
);

test(
  'TILE_007: names can be read when icons do not load',
  { tag: ['@games', '@negative', '@AC-06'] },
  async ({ page, lobby, launchUrl }) => {
    await page.route(/\/assets\/.*\.(svg|png)$/i, (route) => route.abort());
    const { offered } = await openLobby(lobby, launchUrl);

    await expect.poll(async () => (await lobby.tilesWithoutIcon()).length).toBe(offered.size);
    const tiles = await lobby.listGames();
    expect(tiles.filter((tile) => !tile.displayName)).toEqual([]);
    await expect(lobby.gameTabs.getByText(tiles[0].displayName, { exact: true })).toBeVisible();
    expect(await lobby.findCrash()).toBe('');
  },
);
