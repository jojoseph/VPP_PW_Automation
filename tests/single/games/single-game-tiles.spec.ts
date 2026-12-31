import { test, expect } from '../../../src/fixtures/test';
import { covers, slow } from '../../../src/utils/covers';
import { readFeed, shownTime } from '../../../src/utils/event-feed';
import { agreedGames } from '../../../test-data/single-games';

test(
  'TIL_001: there is one tile for each agreed game',
  { tag: covers('TIL-AC01', 'positive', 'TIL-001') },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const names = (await game.listTiles()).map((tile) => tile.name);
    for (const { key, tile } of agreedGames) {
      expect
        .soft(
          names.filter((name) => tile.test(name)),
          `Tiles of ${key}`,
        )
        .toHaveLength(1);
    }
    expect(names, 'All tiles').toHaveLength(agreedGames.length);
  },
);

test(
  'TIL_010: fast switching between tiles ends on the last one',
  { tag: covers('TIL-AC02', 'negative', 'TIL-010') },
  async ({ page, game, network, launchUrl }) => {
    const { server } = await game.launchAndReadConfig(launchUrl);
    const last = (await game.tiles.count()) - 1;
    await test.step('Choose every tile within two seconds', async () => {
      for (let index = 0; index <= last; index++) await game.tiles.nth(index).click();
    });
    await expect(game.tiles.nth(last)).toHaveAttribute('data-selected', 'true');
    await expect(game.events.first()).toBeVisible();
    const { id } = await game.openTile(last);
    const wanted = async () =>
      (await readFeed(page, network, server, id)).map((event) => shownTime(event.eventTimeDate));
    await expect
      .poll(async () => (await wanted()).includes((await game.listTimes())[1]), {
        message: 'The events should belong to the last tile',
        intervals: [2_000],
      })
      .toBe(true);
  },
);

test(
  'TIL_011: the time on a tile is the time of its next event',
  { tag: covers('TIL-AC02', 'positive', 'TIL-011') },
  async ({ game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    for (const { key, tile } of agreedGames) {
      await game.openGame(tile);
      // The time changes when an event begins, so both are read until they agree.
      await expect(async () => {
        const { time } = (await game.listTiles()).find(({ name }) => tile.test(name))!;
        if (/live/i.test(time)) return;
        expect((await game.listTimes()).slice(0, 2), `${key}: the first events`).toContain(time);
      }).toPass({ timeout: 15_000 });
    }
  },
);

test(
  'TIL_012: a tile shows LIVE only while its event runs, and then the next time',
  { tag: slow(covers('TIL-AC02', 'positive', 'TIL-012', 'TIL-013')) },
  async ({ game, launchUrl }) => {
    test.setTimeout(420_000);
    await game.launchAndReadConfig(launchUrl);
    // Another tile is open, so this one must change without help.
    await game.openGame(/nfl/i);
    const read = async () =>
      (await game.listTiles()).find(({ name }) => /soccer/i.test(name))!.time.toUpperCase();
    const seen: string[] = [];
    await test.step('Watch the Soccer tile until it shows two new times', () =>
      expect
        .poll(
          async () => {
            const now = await read();
            if (seen.at(-1) !== now) seen.push(now);
            return seen.filter((text) => text !== 'LIVE').length;
          },
          { message: 'Different times on the tile', timeout: 300_000, intervals: [1_000] },
        )
        .toBeGreaterThan(2));
    expect(seen, 'LIVE between two times').toContain('LIVE');
    const times = seen.filter((text) => text !== 'LIVE');
    expect(new Set(times).size, `Times in turn: ${times.join(', ')}`).toBe(times.length);
  },
);
