import { test, expect } from '../../../src/fixtures/test';
import type { SingleGameHelp } from '../../../src/pages/SingleGameHelp';
import { isEnglish } from '../../../src/utils/language';
import { hasFormat, isSameValue, oddsFormats } from '../../../src/utils/odds';
import { showProblem } from '../../../src/utils/problem-picture';
import { findEnglish } from '../../../src/utils/screen-text';

const currencyOf = (launchUrl: URL) => launchUrl.searchParams.get('currency') ?? '';

const selectedOdds = async (help: SingleGameHelp) => {
  const checked = await Promise.all(oddsFormats.map((format) => help.odds(format).isChecked()));
  return oddsFormats.filter((_, index) => checked[index]);
};

test(
  'SETTINGS_001: the settings offer languages, three odds formats and Show video',
  { tag: ['@single', '@smoke', '@positive', '@AC-20'] },
  async ({ game, help, launchUrl }) => {
    const { config } = await game.launchAndReadConfig(launchUrl);
    await help.openSettings();
    const offered = await help.readLanguages();
    const configured = config.bmsOperatorConfig?.supportedLanguages?.split(',') ?? [];
    expect(offered.map(({ code }) => code).sort(), 'Languages of the configuration').toEqual(
      configured.map((code) => code.trim()).sort(),
    );
    expect(offered.filter(({ isSelected }) => isSelected)).toHaveLength(1);
    expect(await selectedOdds(help), 'One format is selected').toHaveLength(1);
    await expect(help.showVideo).toBeChecked();
  },
);

test(
  'SETTINGS_002: the game is shown in each language that is chosen',
  { tag: ['@single', '@localization', '@positive', '@AC-21'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await help.openSettings();
    const offered = await help.readLanguages();
    expect(offered.length, 'Offered languages').toBeGreaterThan(0);
    for (const { code } of offered) {
      await help.chooseLanguage(code);
      const [selected] = (await help.readLanguages()).filter(({ isSelected }) => isSelected);
      expect(selected.code).toBe(code);
      if (isEnglish(code)) continue;
      await expect
        .poll(async () => findEnglish(await game.readTexts(), 'single', code), {
          message: `Still in English for ${code}`,
          timeout: 10_000,
        })
        .toEqual([]);
    }
  },
);

const formats = [
  { id: 'SETTINGS_003', title: 'American', format: 'AMERICAN' },
  { id: 'SETTINGS_004', title: 'Decimal', format: 'DECIMAL' },
  { id: 'SETTINGS_005', title: 'Fractional', format: 'FRACTIONAL' },
] as const;
for (const { id, title, format } of formats) {
  test(
    `${id}: ${title} odds are shown in the markets of every game`,
    { tag: ['@single', '@positive', '@AC-22'] },
    async ({ game, help, launchUrl }) => {
      await game.launchAndReadConfig(launchUrl);
      await game.openLaterEvent();
      const currency = currencyOf(launchUrl);
      const start = format === 'AMERICAN' ? 'FRACTIONAL' : 'AMERICAN';
      await help.chooseOdds(start);
      const before = await game.readPrices();
      await help.chooseOdds(format);
      const wrong: string[] = [];
      await test.step('Compare the prices before and after', async () => {
        const after = await game.readPrices();
        expect(after.length, 'Number of prices').toBe(before.length);
        const changed = after.filter((price, index) => !isSameValue(before[index], price));
        for (const [index, price] of after.entries()) {
          if (!isSameValue(before[index], price)) wrong.push(`${before[index]} became ${price}`);
        }
        if (changed.length) await showProblem(game.prices, 'Prices with another value', changed);
      });
      for (const [index, { name }] of (await game.listTiles()).entries()) {
        await test.step(`Read the prices of ${name}`, async () => {
          const { hasEvents } = await game.openTile(index);
          if (!hasEvents) return;
          await game.openLaterEvent();
          const bad = (await game.readPrices()).filter(
            (price) => !hasFormat(price, format, currency),
          );
          if (!bad.length) return;
          const examples = [...new Set(bad)].slice(0, 3).join(', ');
          wrong.push(`${name}: ${examples}`);
          await showProblem(game.prices, `${name}: ${examples}`, bad);
        });
      }
      expect(wrong, `Wrong ${title} odds for ${currency}`).toEqual([]);
    },
  );
}

test(
  'SETTINGS_006: the bet slip shows the price in the chosen format',
  { tag: ['@single', '@positive', '@AC-23'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    for (const format of oddsFormats) {
      await help.chooseOdds(format);
      await game.addBet();
      const [price] = await game.readPrices();
      expect(await game.readSlipPrice(), `Price on the slip, ${format}`).toBe(price);
      await game.clearSlip();
    }
  },
);

test(
  'SETTINGS_007: the video goes away when Show video is switched off',
  { tag: ['@single', '@smoke', '@positive', '@AC-24'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await expect(help.video).toBeVisible();
    await help.setVideo(false);
    await expect(help.video).toBeHidden();
    await game.addBet();
    await expect(game.placeButton).toBeVisible();
    await expect(help.video).toBeHidden();
  },
);

test(
  'SETTINGS_008: the video returns when Show video is switched on again',
  { tag: ['@single', '@positive', '@AC-24'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await help.setVideo(false);
    await expect(help.video).toBeHidden();
    await help.setVideo(true);
    await expect(help.video).toBeVisible();
  },
);

test(
  'SETTINGS_009: closing the settings without a change changes nothing',
  { tag: ['@single', '@negative', '@AC-25'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openLaterEvent();
    const before = await game.readPrices();
    await help.openSettings();
    await help.closeSettings();
    expect(await game.readPrices()).toEqual(before);
    await expect(help.video).toBeVisible();
  },
);

test(
  'SETTINGS_010: only one odds format is selected, and no price keeps the old one',
  { tag: ['@single', '@negative', '@AC-26'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await game.openLaterEvent();
    let old: (typeof oddsFormats)[number] = 'AMERICAN';
    await help.chooseOdds(old);
    for (const format of ['FRACTIONAL', 'DECIMAL', 'AMERICAN'] as const) {
      await help.openSettings();
      await help.odds(format).check();
      expect(await selectedOdds(help)).toEqual([format]);
      await help.closeSettings();
      const kept = (await game.readPrices()).filter((price) =>
        hasFormat(price, old, currencyOf(launchUrl)),
      );
      expect(kept, `Still ${old}`).toEqual([]);
      old = format;
    }
  },
);

test(
  'SETTINGS_011: the odds are American, the default, after the page is loaded again',
  { tag: ['@single', '@positive', '@AC-27'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await help.chooseOdds('DECIMAL');
    await game.launchAndReadConfig(launchUrl);
    await help.openSettings();
    expect(await selectedOdds(help), 'Selected after loading again').toEqual(['AMERICAN']);
    await help.closeSettings();
    await game.openLaterEvent();
    const currency = currencyOf(launchUrl);
    const other = (await game.readPrices()).filter(
      (price) => !hasFormat(price, 'AMERICAN', currency),
    );
    if (other.length) await showProblem(game.prices, 'Not American odds', other);
    expect(other, 'Not American odds').toEqual([]);
  },
);

test(
  'SETTINGS_012: the video stays hidden after the page is loaded again',
  { tag: ['@single', '@positive', '@AC-27'] },
  async ({ game, help, launchUrl }) => {
    await game.launchAndReadConfig(launchUrl);
    await help.setVideo(false);
    await game.launchAndReadConfig(launchUrl);
    await help.openSettings();
    await expect(help.showVideo).not.toBeChecked();
    await expect(help.video).toBeHidden();
  },
);
