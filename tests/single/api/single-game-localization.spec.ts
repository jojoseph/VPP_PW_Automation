import { test, expect } from '../../../src/fixtures/test';

test(
  'API_016: the single game loads the wording of the chosen language',
  { tag: ['@single', '@api', '@localization', '@smoke', '@positive', '@AC-07'] },
  async ({ page, game, launchUrl, language }) => {
    const files = new Map<string, number>();
    page.on('response', (response) => {
      const code = /\/translations\/([\w-]+)\.json/.exec(response.url())?.[1];
      if (code) files.set(code, response.status());
    });
    await game.launchAndReadConfig(launchUrl);
    // The general file of the language is enough: "en" for "en-GB".
    const wanted = [language, language.split('-')[0]];
    const isLoaded = () => wanted.some((code) => files.get(code) === 200);
    await expect
      .poll(() => (isLoaded() ? 'loaded' : `only ${[...files.keys()].join(', ') || 'none'}`), {
        message: `Wording file for ${language}`,
        timeout: 10_000,
      })
      .toBe('loaded');
  },
);
