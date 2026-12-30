import { test, expect } from '../../src/fixtures/test';
import { amountProblem, isEnglish } from '../../src/utils/language';
import { findEnglish, findTechnical } from '../../src/utils/screen-text';
import { player } from '../../test-data/player';

test.beforeEach(async ({ lobby, launchUrl }) => {
  await lobby.launch(launchUrl);
  await expect(lobby.balance(player.balanceSymbol)).toBeVisible();
  await expect(lobby.events.first().describe('the first event')).toBeVisible();
});

test(
  'LANG_001: the lobby is shown in the chosen language',
  { tag: ['@games', '@localization', '@smoke', '@positive', '@AC-02'] },
  async ({ lobby, language }) => {
    const find = async () => findEnglish(await lobby.readTexts(), 'multi', language);
    if (isEnglish(language)) return expect.poll(find).not.toEqual([]);
    // The lobby shows English for a moment, until it has loaded its wording.
    await expect
      .poll(find, { message: `Still in English for ${language}`, timeout: 15_000 })
      .toEqual([]);
  },
);

test(
  'LANG_002: the bet slip is shown in the chosen language',
  { tag: ['@games', '@localization', '@positive', '@AC-03'] },
  async ({ lobby, slip, language }) => {
    await slip.openEarliestEvent(3);
    await slip.addRandom(1);
    const find = async () => findEnglish(await lobby.readSlipTexts(), 'multi', language);
    if (isEnglish(language)) return expect.poll(find).not.toEqual([]);
    await expect
      .poll(find, { message: `Still in English for ${language}`, timeout: 15_000 })
      .toEqual([]);
  },
);

test(
  'LANG_003: the balance has the format of the chosen language',
  { tag: ['@games', '@localization', '@positive', '@AC-04'] },
  async ({ lobby, language }) => {
    const text = await lobby.balance(player.balanceSymbol).innerText();
    expect(amountProblem(text, language, player.currency), `Balance in ${language}`).toBe('');
  },
);

test(
  'LANG_004: no technical text is shown in the lobby',
  { tag: ['@games', '@localization', '@negative', '@AC-05'] },
  async ({ lobby, language }) => {
    expect(findTechnical(await lobby.readTexts()), `Technical text in ${language}`).toEqual([]);
  },
);

test(
  'LANG_005: no text in the lobby is cut off or covered',
  { tag: ['@games', '@localization', '@negative', '@AC-06'] },
  async ({ lobby, language }) => {
    await expect
      .poll(() => lobby.findCutTexts(), {
        message: `Text that does not fit in ${language}`,
        timeout: 10_000,
      })
      .toEqual([]);
  },
);
