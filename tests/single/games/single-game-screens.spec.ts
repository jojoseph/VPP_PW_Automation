import { test, expect } from '../../../src/fixtures/test';
import { covers, slow } from '../../../src/utils/covers';
import { agreed, agreedGames, gameOf } from '../../../test-data/single-games';

const seconds = (start: number) => (Date.now() - start) / 1_000;

test(
  'DEV_003: the game fits every width without sideways scrolling',
  { tag: covers('DEV-AC01', 'positive', 'DEV-003') },
  async ({ page, game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    const body = page.frameLocator('#appIframe').locator('body');
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await test.step(`Look at the game ${width} wide`, async () => {
        await page.setViewportSize({ width, height: 800 });
        await expect(game.tiles.first()).toBeInViewport();
        await expect.soft
          .poll(
            () =>
              body.evaluate(
                (item) => item.scrollWidth - item.ownerDocument.defaultView!.innerWidth,
              ),
            { message: `Pixels that are too wide at ${width}`, timeout: 5_000 },
          )
          .toBeLessThanOrEqual(1);
      });
    }
  },
);

test(
  'DEV_008: a price can be chosen and placed with the keyboard alone',
  { tag: covers('DEV-AC02', 'positive', 'DEV-008') },
  async ({ page, game, bets, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openEvent(2);
    await expect(game.prices.first()).toBeVisible();
    await game.events.nth(2).focus();
    await test.step('Press Tab until a price is reached, then Enter', async () => {
      for (let count = 0; count < 40 && !(await bets.boxes.count()); count++) {
        await page.keyboard.press('Tab');
        // The focused element is read from the frame's document, not matched with a `*:focus`
        // locator: an empty match would make every loop wait the full timeout and the test time out.
        const isPrice = await page
          .frameLocator('#appIframe')
          .locator('body')
          .evaluate((body) => {
            const item = body.ownerDocument.activeElement;
            return !!item && item.querySelectorAll('h3').length === 1 && !!item.querySelector('h3');
          })
          .catch(() => false);
        if (isPrice) {
          await page.keyboard.press('Enter');
          await new Promise((done) => setTimeout(done, 1_000));
        }
      }
    });
    await expect(bets.boxes, 'A bet that was added with the keyboard').toHaveCount(1, {
      timeout: 5_000,
    });
  },
);

test(
  'DEV_009: GAME RULES can be closed with Escape, and the focus returns',
  { tag: covers('DEV-AC02', 'positive', 'DEV-009') },
  async ({ page, game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await help.openRules();
    const inside = await help.rules.evaluate((dialog) => dialog.contains(document.activeElement));
    expect.soft(inside, 'The focus is inside the window').toBe(true);
    await test.step('Press Escape', () => page.keyboard.press('Escape'));
    await expect(help.rules).toBeHidden({ timeout: 5_000 });
    const focused = page.frameLocator('#appIframe').locator('*:focus');
    await expect(focused, 'The focus after closing').toContainText(/game rules/i, {
      timeout: 5_000,
    });
  },
);

test(
  'DEV_011: text has enough contrast',
  { tag: covers('DEV-AC02', 'positive', 'DEV-011') },
  async ({ page, game, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('NFL').tile);
    await game.addBet();
    const weak = await page
      .frameLocator('#appIframe')
      .locator('h1, h2, h3, h4, h5, h6, span, p')
      .filter({ visible: true })
      .evaluateAll((items) => {
        const parse = (text: string) => (text.match(/[\d.]+/g) ?? []).map(Number);
        const light = (rgb: number[]) => {
          const [r, g, b] = rgb
            .slice(0, 3)
            .map((c) => c / 255)
            .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const found = new Set<string>();
        for (const item of items) {
          // Interactive controls (odds buttons, the Betslip and Account bars) are skipped: their
          // real background is a colour or image set with CSS this simple walk cannot read, so the
          // ratio would be wrong. Their contrast is a design review, not this measurement.
          if (item.closest('button, a, [role="button"], [role="link"], [role="tab"]')) continue;
          const text = [...item.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent?.trim())
            .join('');
          if (!text) continue;
          const style = getComputedStyle(item);
          let back: number[] | undefined;
          let isFlat = true;
          for (let area: Element | null = item; area && !back; area = area.parentElement) {
            const { backgroundColor, backgroundImage, opacity } = getComputedStyle(area);
            if (backgroundImage !== 'none' || opacity !== '1') isFlat = false;
            const colour = parse(backgroundColor);
            if ((colour[3] ?? 1) === 1) back = colour;
            else if (colour[3] > 0) isFlat = false;
          }
          // Text over pictures and see-through areas cannot be measured like this.
          if (!isFlat) continue;
          const levels = [light(parse(style.color)), light(back ?? [255, 255, 255])];
          const ratio = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
          const size = parseFloat(style.fontSize);
          const isLarge = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          if (ratio < (isLarge ? 3 : 4.5)) found.add(`${ratio.toFixed(1)} : 1 for "${text}"`);
        }
        return [...found];
      });
    expect(weak, 'Texts with less than 4.5 : 1, or 3 : 1 for large text').toEqual([]);
  },
);

test(
  'VID_005: the game can be used when the video cannot load',
  { tag: covers('VID-AC01', 'negative', 'VID-005') },
  async ({ page, game, launchUrl }) => {
    await test.step('Block every video (simulated by the test)', () =>
      page.route(/\.(?:m3u8|mp4|ts|webm)(?:\?|$)|ivs|playback/i, (route) => route.abort()));
    await game.launchAndReadConfig(launchUrl);
    await game.addBet();
    await game.enterStakes('1');
    await game.placeAndConfirm();
  },
);

test(
  'VID_012: the bets of an event stay listed while it runs',
  { tag: slow(covers('VID-AC02', 'positive', 'VID-012', 'VID-013')) },
  async ({ game, card, bets, network, launchUrl }) => {
    test.setTimeout(420_000);
    await game.launchAndReadConfig(launchUrl);
    await game.openGame(gameOf('Soccer').tile);
    await game.openEvent(2);
    const prices = await card.pricesOf('Match Result');
    for (let index = 0; index < 3; index++) {
      await bets.add(prices.nth(index));
    }
    const slip = await bets.read();
    await game.enterStakes('1');
    await game.placeAndConfirm();
    const start = Date.parse(network.money.rows[0].time);
    await test.step('Wait until the event has run for ten seconds', () =>
      expect.poll(() => Date.now() > start + 10_000, { timeout: 200_000 }).toBe(true));
    await bets.openActive();
    // Each of the three bets placed here must still be listed on this event. The player can carry
    // other bets on a same-named event (team pairings repeat each cycle), so the match is by this
    // test's own selections and stake, not by the event name alone.
    const event = network.money.rows[0].event.toLowerCase();
    const active = await bets.readActive();
    for (const bet of slip) {
      const listed = active.filter(
        (item) =>
          item.event.toLowerCase() === event &&
          item.selection.toLowerCase() === bet.selection.toLowerCase() &&
          item.cost === 1,
      );
      expect(listed, `${bet.selection} is still listed while the event runs`).not.toHaveLength(0);
      expect(listed[0].market).toBe('Match Result');
    }
  },
);

test(
  'NET_003: the game works on a slow mobile network',
  { tag: slow(covers('NET-AC01', 'negative', 'NET-003')) },
  async ({ page, context, game, launchUrl }) => {
    test.setTimeout(300_000);
    await test.step('Slow the network down to 3G (simulated by the test)', async () => {
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 300,
        downloadThroughput: (1_600 * 1_024) / 8,
        uploadThroughput: (750 * 1_024) / 8,
      });
    });
    await game.launch(launchUrl);
    await expect(game.tiles.first()).toBeVisible({ timeout: 180_000 });
    await expect(game.events.first()).toBeVisible({ timeout: 60_000 });
    await game.addBet();
  },
);

test(
  `PER_001: 19 of 20 launches show prices within ${agreed.openSeconds} seconds`,
  { tag: slow(covers('PER-AC01', 'positive', 'PER-001')) },
  async ({ context, page, game, launchUrl }) => {
    test.setTimeout(600_000);
    await game.launchAndReadConfig(launchUrl);
    const times: number[] = [];
    for (let count = 0; count < 20; count++) {
      const isEmpty = count % 2 === 0;
      await test.step(`Open the game with ${isEmpty ? 'an empty' : 'a filled'} cache`, async () => {
        if (isEmpty) {
          const session = await context.newCDPSession(page);
          await session.send('Network.clearBrowserCache');
        }
        const start = Date.now();
        await game.refresh();
        times.push(seconds(start));
      });
    }
    const slow = times.filter((time) => time > agreed.openSeconds);
    expect(slow.length, `Slow launches in seconds: ${slow.join(', ')}`).toBeLessThan(2);
  },
);

test(
  `PER_002: 19 of 20 changes of the game or event take at most ${agreed.changeSeconds} seconds`,
  { tag: slow(covers('PER-AC01', 'positive', 'PER-002')) },
  async ({ game, card, launchUrl }) => {
    test.setTimeout(300_000);
    await game.launchAndReadConfig(launchUrl);
    const times: number[] = [];
    const measure = async (change: () => Promise<unknown>) => {
      const start = Date.now();
      await change();
      await expect(card.prices.first().or(card.headings.first()).first()).toBeVisible();
      times.push(seconds(start));
    };
    while (times.length < 20) {
      for (const { tile } of agreedGames) {
        await measure(() => game.openGame(tile));
        await measure(() => game.openEvent(3));
      }
    }
    const slow = times.filter((time) => time > agreed.changeSeconds);
    expect(slow.length, `Slow changes in seconds: ${slow.join(', ')}`).toBeLessThan(2);
  },
);
