import { test, expect } from '../../../src/fixtures/test';
import { covers, slow } from '../../../src/utils/covers';
import { gapsOf, readFeed, shownTime, type FeedEvent } from '../../../src/utils/event-feed';
import { placeBet } from '../../../src/utils/game-server';
import { agreed, agreedGames, gameOf } from '../../../test-data/single-games';

const minute = 60_000;

/** The clock of the server minus the clock of this PC, in milliseconds. */
const clockDifference = (config: object) =>
  (config as { initialPlatformTime: number }).initialPlatformTime - Date.now();

test(
  'SCH_002: a finished event leaves the list, and a new one is added',
  { tag: slow(covers('SCH-AC01', 'negative', 'SCH-002')) },
  async ({ game, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    const [first, ...others] = await game.listTimes();
    await test.step(`Wait until the event at ${first} is over`, () =>
      expect
        .poll(() => game.listTimes(), { timeout: 180_000, intervals: [2_000] })
        .not.toContain(first));
    const now = await game.listTimes();
    expect(now.slice(0, 3), 'The next events move up').toEqual(others.slice(0, 3));
    expect(now.length, 'A new event at the end').toBeGreaterThanOrEqual(others.length + 1);
  },
);

for (const { key, tile, cycle } of agreedGames) {
  test(
    `SCH_${{ NFL: '030', NHL: '031', Soccer: '032', NBA: '033', Horses: '034' }[key]}: ${key} lists every event of the next ${agreed.scheduleMinutes} minutes`,
    { tag: covers('SCH-AC01', 'boundary', 'SCH-003', 'SCH-004') },
    async ({ page, game, network, launchUrl }) => {
      const { server } = await game.launchAndReadConfig(launchUrl);
      const id = await game.openGame(tile);
      const feed = await readFeed(page, network, server, id, 60);
      const wanted = feed
        .filter(({ eventTimeDate }) => {
          const ahead = eventTimeDate - Date.now();
          return ahead > cycle * minute && ahead < (agreed.scheduleMinutes - cycle) * minute;
        })
        .map((event) => shownTime(event.eventTimeDate));
      const shown = await game.listTimes();
      expect(wanted.length, 'Events of the server in this time').toBeGreaterThan(0);
      expect(shown, `Events that ${key} shows`).toEqual(expect.arrayContaining(wanted));
    },
  );
}

test(
  'SCH_005: each game has the agreed time between two events',
  { tag: covers('SCH-AC01', 'boundary', 'SCH-005') },
  async ({ page, game, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    for (const { key, tile, cycle } of agreedGames) {
      const id = await game.openGame(tile);
      const gaps = gapsOf(await readFeed(page, network, server, id));
      expect.soft(new Set(gaps), `${key}: minutes between two events`).toEqual(new Set([cycle]));
    }
  },
);

test(
  'SCH_009: every NFL event starts one minute after an NHL event',
  { tag: covers('SCH-AC02', 'positive', 'SCH-009', 'SCH-010') },
  async ({ page, game, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const read = async (key: 'NFL' | 'NHL') =>
      readFeed(page, network, server, await game.openGame(gameOf(key).tile), 10);
    const [nhl, nfl] = [await read('NHL'), await read('NFL')];
    const times = (events: FeedEvent[]) => events.map((event) => event.eventTimeDate);
    const same = times(nfl).filter((time) => times(nhl).includes(time));
    expect
      .soft(
        same.map((time) => shownTime(time)),
        'Times that both games have',
      )
      .toEqual([]);
    const [from, to] = [times(nhl)[0], times(nhl).at(-1)!];
    const shifts = times(nfl)
      .filter((time) => time > from && time <= to)
      .map((time) => (time - Math.max(...times(nhl).filter((other) => other <= time))) / minute);
    expect(new Set(shifts), 'Minutes from NHL to NFL').toEqual(new Set([1]));
  },
);

test(
  'SCH_011: the schedule stays the same after a refresh',
  { tag: covers('SCH-AC02', 'positive', 'SCH-011') },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const read = async () => {
      const lists: Record<string, string[]> = {};
      for (const key of ['NHL', 'NFL'] as const) {
        await game.openGame(gameOf(key).tile);
        lists[key] = (await game.listTimes()).slice(2, 8);
      }
      return lists;
    };
    const before = await read();
    await game.refresh();
    const after = await read();
    for (const key of ['NHL', 'NFL']) {
      // One event may have ended in between.
      expect(after[key].slice(0, 4), key).toEqual(
        before[key].slice(before[key].indexOf(after[key][0])).slice(0, 4),
      );
    }
  },
);

test(
  'SCH_013: betting closes at the agreed time, and the next event is chosen',
  { tag: slow(covers('SCH-AC03', 'boundary', 'SCH-013', 'SCH-015')) },
  async ({ page, game, card, network, launchUrl }) => {
    test.setTimeout(300_000);
    const { config, server } = await game.launchAndReadConfig(launchUrl);
    const difference = clockDifference(config);
    const id = await game.openGame(gameOf('Soccer').tile);
    const feed = await readFeed(page, network, server, id);
    const next = feed.find(({ eventTimeDate }) => eventTimeDate - Date.now() > 25_000)!;
    const time = shownTime(next.eventTimeDate);
    await game.openEvent((await game.listTimes()).indexOf(time));
    await card.open('Match Result');
    await expect(game.prices.first()).toBeVisible();
    await test.step(`Wait until the event at ${time} can no longer be chosen`, () =>
      expect.poll(() => game.chosenTime(), { timeout: 120_000, intervals: [250] }).not.toBe(time));
    const left = (next.eventTimeDate - (Date.now() + difference)) / 1_000;
    expect(left, 'Seconds before the start when betting closed').toBeGreaterThan(
      agreed.noMoreBets - 3,
    );
    expect(left, 'Seconds before the start when betting closed').toBeLessThan(
      agreed.noMoreBets + 3,
    );
    const later = shownTime(next.eventTimeDate + minute);
    await expect.poll(() => game.chosenTime(), 'The next event is chosen').toBe(later);
  },
);

test(
  'SCH_014: a bet that arrives after closing is refused with a message',
  { tag: slow(covers('SCH-AC03', 'negative', 'SCH-014', 'FAI-009')) },
  async ({ page, server, game, bets, card, network, launchUrl }) => {
    test.setTimeout(300_000);
    const { server: address } = await game.launchAndReadConfig(launchUrl);
    const id = await game.openGame(gameOf('Soccer').tile);
    const feed = await readFeed(page, network, address, id);
    const next = feed.find(({ eventTimeDate }) => eventTimeDate - Date.now() > 25_000)!;
    await game.openEvent((await game.listTimes()).indexOf(shownTime(next.eventTimeDate)));
    await bets.add((await card.pricesOf('Match Result')).first());
    await game.enterStakes('1');
    const balance = await game.readBalance();
    server.hold(placeBet, 'question');
    await game.placeBet();
    await test.step('Let the bet arrive only after the event has started', async () => {
      await expect
        .poll(() => Date.now() > next.eventTimeDate + 3_000, { timeout: 120_000 })
        .toBe(true);
      server.release();
    });
    const call = () => network.log.calls.find(({ name }) => name === 'Place bet');
    await expect.poll(() => call()?.response, 'The answer of the server').toBeTruthy();
    expect(call()!.problems.join(), 'The server should refuse the bet').toContain('error');
    expect(await game.readBalance()).toBe(balance);
    await expect(game.placedMessage).toBeHidden();
    await expect(game.closedBox).toBeVisible({ timeout: 10_000 });
  },
);

test(
  'SCH_016: a running event that the player opens stays open until it ends',
  { tag: slow(covers('SCH-AC03', 'positive', 'SCH-016', 'SCH-017')) },
  async ({ game, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    const isLive = async () =>
      /live/i.test((await game.listTiles()).find(({ name }) => /nfl/i.test(name))!.time);
    await test.step('Wait until an event runs', () =>
      expect.poll(isLive, { timeout: 200_000, intervals: [1_000] }).toBe(true));
    const time = await game.openEvent(0);
    await test.step('Wait 15 seconds', () => new Promise((done) => setTimeout(done, 15_000)));
    if (await isLive()) expect(await game.chosenTime(), 'The chosen event').toBe(time);
    await test.step('Wait until it has ended', () =>
      expect.poll(isLive, { timeout: 150_000, intervals: [1_000] }).toBe(false));
    await expect.poll(() => game.chosenTime(), 'The next event is chosen').not.toBe(time);
  },
);

/** Zones on both sides of the ocean, and one where midnight is within the next half hour. */
const zones = [
  {
    id: 'SCH_020',
    name: 'New York',
    zone: () => 'America/New_York',
    criterion: 'SCH-AC04',
    cases: ['SCH-020'],
  },
  {
    id: 'SCH_022',
    name: 'London',
    zone: () => 'Europe/London',
    criterion: 'SCH-AC04',
    cases: ['SCH-020'],
  },
  {
    id: 'SCH_006',
    name: 'a place just before midnight',
    zone: midnightZone,
    criterion: 'SCH-AC01',
    cases: ['SCH-006'],
  },
];
function midnightZone(): string {
  const left = (timeZone: string) => {
    const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone });
    const [hours, minutes] = clock.format(Date.now()).split(':').map(Number);
    return 24 * 60 - hours * 60 - minutes;
  };
  return Intl.supportedValuesOf('timeZone')
    .filter((zone) => left(zone) > 4)
    .sort((a, b) => left(a) - left(b))[0];
}
for (const { id, name, zone, criterion, cases } of zones) {
  test.describe(name, () => {
    test.use({ timezoneId: async ({}, use) => use(zone()) });
    test(
      `${id}: event times are right for a player in ${name}`,
      { tag: covers(criterion, 'positive', ...cases) },
      async ({ page, game, network, launchUrl, timezoneId }) => {
        const { server } = await game.launchAndReadConfig(launchUrl);
        const feed = await readFeed(page, network, server, await game.openGame(gameOf('NHL').tile));
        const wanted = feed.map((event) => shownTime(event.eventTimeDate, timezoneId));
        const shown = await game.listTimes();
        expect(shown.slice(1, 9), `Times in ${timezoneId}`).toEqual(
          wanted.slice(wanted.indexOf(shown[1])).slice(0, shown.slice(1, 9).length),
        );
        expect(shown.length, 'Events in the list').toBeGreaterThan(8);
      },
    );
  });
}

test(
  'SCH_021: a wrong clock of the PC does not open a closed event',
  { tag: covers('SCH-AC04', 'negative', 'SCH-021') },
  async ({ page, game, network, launchUrl }) => {
    await test.step('Set the clock of the browser ten minutes back', () =>
      page.clock.install({ time: Date.now() - 10 * minute }));
    const { server } = await game.launchAndReadConfig(launchUrl);
    const feed = await readFeed(page, network, server, await game.openGame(gameOf('NHL').tile));
    const coming = feed.map((event) => shownTime(event.eventTimeDate));
    const past = (await game.listTimes()).filter((time) => !coming.includes(time));
    expect(past.slice(1), 'Past events in the list, beside a running one').toEqual([]);
  },
);
