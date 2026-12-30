import { test, expect } from '../../../src/fixtures/test';
import { callApi } from '../../../src/utils/api';
import { launchValues } from '../../../src/utils/api-contracts';

interface Feed {
  eventDetails: { eventId: number; channel: string; eventTimeDate: number }[] | null;
}
interface PlaceBet {
  Bets: { Stake: number; Selection: { Channel: string; EventTime: number; MarketId: string }[] }[];
}

test(
  'API_010: the single game configuration has a version and complete games',
  { tag: ['@single', '@api', '@smoke', '@positive', '@AC-10'] },
  async ({ game, launchUrl }) => {
    const { config } = await game.launchAndReadConfig(launchUrl);
    expect(config.vppVersion).toBeTruthy();
    expect(config.games.length).toBeGreaterThan(0);
    for (const item of config.games) {
      expect(item.gameUid, 'gameUid').toBeTruthy();
      expect(item.gameName, `${item.gameUid} gameName`).toBeTruthy();
    }
    expect(new Set(config.games.map((item) => item.gameUid)).size).toBe(config.games.length);
  },
);

test(
  'API_011: the configuration request has the values of the launch URL',
  { tag: ['@single', '@api', '@positive', '@AC-11'] },
  async ({ game, launchUrl, network }) => {
    const wanted = launchValues(launchUrl);
    await game.launchAndReadConfig(launchUrl);
    const find = () => network.log.calls.find((call) => call.name === 'Game configuration');
    await expect.poll(find).toBeTruthy();
    const { params, problems } = find()!;
    expect(params).toMatchObject(wanted);
    expect(problems).toEqual([]);
  },
);

test(
  'API_012: the event feed of every tile answers quickly with correct events',
  { tag: ['@single', '@api', '@positive', '@AC-12'] },
  async ({ page, game, launchUrl, network }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    for (const [index, { name }] of (await game.listTiles()).entries()) {
      const { id } = await game.openTile(index);
      const address = `${server}/bms-logic/channel/${encodeURIComponent(id)}/nextEvents/9`;
      const { status, body, ms } = await callApi(page, network, address);
      expect(status, name).toBe(200);
      expect(ms, `${name} answer time in ms`).toBeLessThan(5_000);
      const events = (body as Feed).eventDetails ?? [];
      expect(events.length, `${name} events`).toBeGreaterThan(0);
      expect(new Set(events.map((event) => event.channel))).toEqual(new Set([id]));
      const times = events.map((event) => event.eventTimeDate);
      expect(times, `${name} events in order`).toEqual([...times].sort((a, b) => a - b));
    }
  },
);

test(
  'API_013: a single game bet is sent with the right game, event and stake, and is accepted',
  { tag: ['@single', '@api', '@positive', '@AC-13'] },
  async ({ game, launchUrl, network }) => {
    await game.launchAndReadConfig(launchUrl);
    const { id } = await game.openTile(0);
    await game.addBet();
    await game.stake.fill('1');
    await game.placeBet();

    const find = () => network.log.calls.find((call) => call.name === 'Place bet');
    await expect.poll(() => find()?.response).toBeTruthy();
    const call = find()!;
    const { Bets } = JSON.parse(call.request!) as PlaceBet;
    expect(Bets).toHaveLength(1);
    expect(Bets[0].Stake, 'Stake in cents').toBe(100);
    expect(Bets[0].Selection[0].Channel).toBe(id);
    expect(Bets[0].Selection[0].MarketId).toBeTruthy();
    expect(Bets[0].Selection[0].EventTime, 'Event in the future').toBeGreaterThan(Date.now());
    expect(call.problems).toEqual([]);
    expect(call.response).toContain('"Balance"');
  },
);

test(
  'API_014: no single game call is sent with an undefined value',
  { tag: ['@single', '@api', '@negative', '@AC-14'] },
  async ({ game, launchUrl, network }) => {
    await game.launchAndReadConfig(launchUrl);
    const wrong = () =>
      network.log.calls.flatMap((call) =>
        call.problems
          .filter((problem) => /undefined|null|NaN/.test(problem))
          .map((problem) => `${call.name ?? call.url}: ${problem}`),
      );
    await game.openTile((await game.tiles.count()) - 1);
    expect([...new Set(wrong())]).toEqual([]);
  },
);
