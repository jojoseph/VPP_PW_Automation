import { test, expect } from '../../src/fixtures/test';
import { callApi } from '../../src/utils/api';
import { offeredGames } from '../../src/utils/expected-games';

interface Feed {
  eventDetails: { eventId: number; channel: string; eventTimeDate: number }[] | null;
}

const feedOf = (server: URL, id: string, amount: string | number) =>
  `${server.origin}/bms-logic/channel/${id}/nextEvents/${amount}`;

test(
  'API_001: the configuration has a version and complete games',
  { tag: ['@api', '@smoke', '@positive', '@AC-01'] },
  async ({ lobby, launchUrl }) => {
    const { config } = await lobby.launchAndReadLobby(launchUrl);
    expect(config.vppVersion).toMatch(/\d+\.\d+/);
    expect(config.games.length).toBeGreaterThan(0);
    for (const game of config.games) {
      expect(game.gameUid, 'gameUid').toBeTruthy();
      expect(game.gameName, `${game.gameUid} gameName`).toBeTruthy();
      expect(game.gameCategoryDto?.categoryName, `${game.gameUid} categoryName`).toBeTruthy();
    }
    expect(new Set(config.games.map((game) => game.gameUid)).size).toBe(config.games.length);
  },
);

test(
  'API_002: every event feed answers quickly with correct events',
  { tag: ['@api', '@positive', '@AC-02'] },
  async ({ page, lobby, launchUrl, network }, testInfo) => {
    const { config, server } = await lobby.launchAndReadLobby(launchUrl);
    for (const { gameUid } of [...offeredGames(config.games).values()].flat()) {
      const { status, body, ms } = await callApi(
        page,
        network,
        feedOf(new URL(server), gameUid, 9),
      );
      expect(status, gameUid).toBe(200);
      expect(ms, `${gameUid} answer time in ms`).toBeLessThan(5_000);
      const events = (body as Feed).eventDetails;
      if (!events?.length) {
        testInfo.annotations.push({ type: 'no events', description: gameUid });
        continue;
      }
      for (const event of events) {
        expect(event.channel).toBe(gameUid);
        expect(event.eventId).toBeGreaterThan(0);
      }
      const times = events.map((event) => event.eventTimeDate);
      expect(times, `${gameUid} events in order`).toEqual([...times].sort((a, b) => a - b));
    }
  },
);

const wrongCalls = [
  { id: 'API_003', title: 'an amount that is not a number', amount: 'abc' },
  { id: 'API_004', title: 'an amount below zero', amount: '-1' },
];
for (const { id, title, amount } of wrongCalls) {
  test(
    `${id}: ${title} is refused as a bad request`,
    { tag: ['@api', '@negative', '@AC-03'] },
    async ({ page, launchUrl, network }) => {
      const address = feedOf(launchUrl, 'VPP_Dogs_Flats', amount);
      const { status } = await callApi(page, network, address);
      expect(status, 'A wrong value should give 400, not a server error').toBe(400);
    },
  );
}

test(
  'API_005: an unknown game has no events',
  { tag: ['@api', '@negative', '@AC-03'] },
  async ({ page, launchUrl, network }) => {
    const { status, body } = await callApi(page, network, feedOf(launchUrl, 'NOT_A_GAME', 9));
    expect(status).toBeLessThan(500);
    expect((body as Feed).eventDetails ?? []).toEqual([]);
  },
);

test(
  'API_006: a configuration request without parameters names the missing one',
  { tag: ['@api', '@negative', '@AC-03'] },
  async ({ page, launchUrl, network }) => {
    const address = `${launchUrl.origin}/bms-logic/embed/v1/config`;
    const { status, body } = await callApi(page, network, address);
    expect(status).toBe(400);
    expect((body as { message: string }).message).toMatch(/parameter '\w+' is not present/);
  },
);

test(
  'API_007: a feed refuses the wrong kind of request',
  { tag: ['@api', '@negative', '@AC-03'] },
  async ({ page, launchUrl, network }) => {
    const address = feedOf(launchUrl, 'VPP_Dogs_Flats', 9);
    expect((await callApi(page, network, address, 'POST')).status).toBe(405);
  },
);
