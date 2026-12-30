import { test, expect } from '../../../src/fixtures/test';
import { isEnglish } from '../../../src/utils/language';
import guide from '../../../test-data/single-game-guide.json' with { type: 'json' };

// These tests read the notices that all other tests close.
test.use({ keepNotices: true });

const total = guide.steps.length;
/** Titles are shown in capitals, so only the letters are compared. */
const lower = ({ title, text }: { title: string; text: string }) => ({
  title: title.toLowerCase(),
  text,
});

test(
  'GUIDE_001: the notice opens by itself for a player who signs in for the first time',
  { tag: ['@single', '@smoke', '@positive', '@AC-01'] },
  async ({ game, help, launchUrl, language }) => {
    await help.setFirstLogin(true);
    await game.launch(launchUrl);
    const notice = await help.readNotice();
    if (isEnglish(language)) expect(lower(notice)).toEqual(lower(guide.notice));
    else expect(notice.text, 'The notice has a text').toBeTruthy();
  },
);

test(
  'GUIDE_002: Got it leads from the notice through all six tips',
  { tag: ['@single', '@smoke', '@positive', '@AC-02'] },
  async ({ game, help, launchUrl, language }, testInfo) => {
    await help.setFirstLogin(true);
    await game.launch(launchUrl);
    // The guide points at the prices. GUIDE_008 checks a start before they are there.
    await expect(game.prices.first().describe('the first price')).toBeVisible();
    const shown = [await help.readNotice()];
    await help.acceptNotice();
    for (let number = 1; number <= total; number++) {
      shown.push(await help.readTip(number));
      await help.acceptTip(number);
    }
    // The texts are kept with the result, so that they can be read there.
    await testInfo.attach('Guide texts', {
      body: shown.map(({ title, text }) => `${title}\n${text}`).join('\n\n'),
      contentType: 'text/plain',
    });
    await expect(help.tip).toBeHidden();
    await expect(help.notice).toBeHidden();
    if (isEnglish(language)) {
      expect(shown.map(lower)).toEqual([guide.notice, ...guide.steps].map(lower));
    } else {
      expect(
        shown.every(({ title, text }) => title && text),
        'Every tip has a text',
      ).toBe(true);
    }
  },
);

test(
  'GUIDE_003: HOW TO PLAY starts the whole guide again, each time',
  { tag: ['@single', '@positive', '@AC-05'] },
  async ({ game, help, launchUrl }) => {
    await help.setFirstLogin(false);
    await game.launchAndReadConfig(launchUrl);
    for (const round of [1, 2]) {
      await test.step(`Go through the guide, time ${round}`, async () => {
        await help.openGuide();
        await help.acceptNotice();
        for (let number = 1; number <= total; number++) await help.acceptTip(number);
        await expect(help.tip).toBeHidden();
      });
    }
  },
);

test(
  'GUIDE_004: X on the notice also leads to the first tip',
  { tag: ['@single', '@positive', '@AC-03'] },
  async ({ game, help, launchUrl }) => {
    await help.setFirstLogin(false);
    await game.launchAndReadConfig(launchUrl);
    await help.openGuide();
    await help.closeNotice();
    await expect(help.notice).toBeHidden();
    expect((await help.readTip(1)).title).toBeTruthy();
  },
);

test(
  'GUIDE_005: X on any tip closes the guide',
  { tag: ['@single', '@negative', '@AC-04'] },
  async ({ game, help, launchUrl }) => {
    await help.setFirstLogin(false);
    await game.launchAndReadConfig(launchUrl);
    for (let last = 1; last <= total; last++) {
      await test.step(`Leave the guide on tip ${last}`, async () => {
        await help.openGuide();
        await help.acceptNotice();
        for (let number = 1; number < last; number++) await help.acceptTip(number);
        await help.closeTip(last);
        await expect(help.tip).toBeHidden();
        await expect(help.notice).toBeHidden();
      });
    }
  },
);

test(
  'GUIDE_006: the notice does not open by itself for a returning player',
  { tag: ['@single', '@negative', '@AC-06'] },
  async ({ page, game, help, launchUrl }) => {
    await help.setFirstLogin(false);
    await game.launchAndReadConfig(launchUrl);
    // For a first sign-in it opens within a few seconds.
    await page.waitForTimeout(8_000);
    await expect(help.notice).toBeHidden();
    await expect(help.tip).toBeHidden();
  },
);

test(
  'GUIDE_007: the game can be used after the guide is left early',
  { tag: ['@single', '@negative', '@AC-04'] },
  async ({ game, help, launchUrl }) => {
    await help.setFirstLogin(true);
    await game.launch(launchUrl);
    await help.closeNotice();
    await help.closeTip(1);
    await game.addBet();
    await expect(game.placeButton).toBeVisible();
  },
);

test(
  'GUIDE_008: no tip is left out when the guide starts before the prices are shown',
  { tag: ['@single', '@negative', '@AC-02'] },
  async ({ game, help, launchUrl }) => {
    await help.setFirstLogin(true);
    await game.launch(launchUrl);
    await help.acceptNotice();
    await help.acceptTip(1);
    await help.acceptTip(2);
    await expect(help.tip, 'Tip 3 did not follow tip 2').toContainText(/(?<!\d)3\D+6(?!\d)/);
  },
);
