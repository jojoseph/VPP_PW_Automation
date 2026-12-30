import { test, expect } from '../../src/fixtures/test';

test(
  'API_015: the lobby asks for its configuration in the chosen language',
  { tag: ['@api', '@localization', '@smoke', '@positive', '@AC-07'] },
  async ({ lobby, launchUrl, network, language }) => {
    await lobby.launchAndReadLobby(launchUrl);
    const find = () => network.log.calls.find((call) => call.name === 'Game configuration');
    await expect.poll(find).toBeTruthy();
    expect(find()!.params.lang, 'Language in the configuration request').toBe(language);
    expect(find()!.status).toBe(200);
  },
);
