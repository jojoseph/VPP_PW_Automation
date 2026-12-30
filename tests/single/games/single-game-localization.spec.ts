import { test, expect } from '../../../src/fixtures/test';
import { amountProblem, isEnglish } from '../../../src/utils/language';
import { findEnglish, findTechnical } from '../../../src/utils/screen-text';
import { singlePlayer } from '../../../test-data/player';

test.beforeEach(async ({ game, launchUrl }) => {
  await game.launchAndReadConfig(launchUrl);
});

test(
  'LANG_006: the single game is shown in the chosen language',
  { tag: ['@single', '@localization', '@smoke', '@positive', '@AC-02'] },
  async ({ game, language }) => {
    const find = async () => findEnglish(await game.readTexts(), 'single', language);
    if (isEnglish(language)) return expect.poll(find).not.toEqual([]);
    await expect
      .poll(find, { message: `Still in English for ${language}`, timeout: 15_000 })
      .toEqual([]);
  },
);

test(
  'LANG_007: the single game bet slip is shown in the chosen language',
  { tag: ['@single', '@localization', '@positive', '@AC-03'] },
  async ({ game, language }) => {
    const before = new Set(await game.readTexts());
    await game.addBet();
    // Only what the bet added. LANG_006 checks the rest.
    const find = async () =>
      findEnglish(
        (await game.readTexts()).filter((line) => !before.has(line)),
        'single',
        language,
      );
    if (isEnglish(language)) return expect.poll(find).not.toEqual([]);
    await expect
      .poll(find, { message: `Still in English for ${language}`, timeout: 15_000 })
      .toEqual([]);
  },
);

test(
  'LANG_008: the single game balance has the format of the chosen language',
  { tag: ['@single', '@localization', '@positive', '@AC-04'] },
  async ({ game, language }) => {
    const text = await game.readBalanceText();
    expect(amountProblem(text, language, singlePlayer.currency), `Balance in ${language}`).toBe('');
  },
);

test(
  'LANG_009: no technical text is shown in the single game',
  { tag: ['@single', '@localization', '@negative', '@AC-05'] },
  async ({ game, language }) => {
    expect(findTechnical(await game.readTexts()), `Technical text in ${language}`).toEqual([]);
  },
);

test(
  'LANG_010: no text in the single game is cut off',
  { tag: ['@single', '@localization', '@negative', '@AC-06'] },
  async ({ game, language }) => {
    await expect
      .poll(() => game.findCutTexts(), {
        message: `Text that does not fit in ${language}`,
        timeout: 10_000,
      })
      .toEqual([]);
  },
);
