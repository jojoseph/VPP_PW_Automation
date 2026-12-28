import { test as base } from '@playwright/test';
import { GameLobbyPage } from '../pages/GameLobbyPage';
import { LauncherPage } from '../pages/LauncherPage';
import { getEnvironment, requireEnv } from '../utils/env';
import { player } from '../../test-data/player';

interface Fixtures {
  /** A new, unused launch URL for every test. */
  launchUrl: URL;
  lobby: GameLobbyPage;
}

export const test = base.extend<Fixtures>({
  launchUrl: async ({ context }, use) => {
    const page = await context.newPage();
    const launcher = new LauncherPage(page);
    await launcher.open(
      process.env.LAUNCHER_URL || getEnvironment(requireEnv('TEST_ENV')).launcherUrl,
    );
    await launcher.ensurePlayer(player);
    const url = await launcher.createLaunchUrl(player.id);
    await page.close();
    await use(url);
  },
  lobby: async ({ page }, use) => {
    await use(new GameLobbyPage(page));
  },
});

export { expect } from '@playwright/test';
