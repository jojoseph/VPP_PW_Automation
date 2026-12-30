import type { BrowserContext } from '@playwright/test';
import { LauncherPage } from '../pages/LauncherPage';
import { WalletPage } from '../pages/WalletPage';
import { player, playerFor, singleGame, singlePlayer } from '../../test-data/player';
import { getEnvironment, requireEnv } from './env';
import { launchTypeOf, type LaunchType } from './launch-type';

export { launchTypeOf, type LaunchType };

/** A full game URL replaces the launch pages, for new environments and other ways to launch. */
export const directUrl = (type: LaunchType): string | undefined =>
  (type === 'single' ? process.env.SINGLE_GAME_URL : process.env.MULTI_GAME_URL) || undefined;

/** The page that creates launch URLs. */
export function launchPage(type: LaunchType): string {
  const entered = type === 'single' ? process.env.WALLET_URL : process.env.LAUNCHER_URL;
  const { walletUrl, launcherUrl } = getEnvironment(requireEnv('TEST_ENV'));
  return entered || (type === 'single' ? walletUrl : launcherUrl);
}

/** Creates a new launch URL. The index is the number of the parallel test. */
type Adapter = (context: BrowserContext, index: number, language: string) => Promise<URL>;

const adapters: Record<LaunchType, Adapter> = {
  multi: async (context, index, language) => {
    const page = await context.newPage();
    const user = playerFor(player, index);
    const launcher = new LauncherPage(page);
    await opens(launchPage('multi'), (url) => launcher.open(url));
    await launcher.ensurePlayer(user);
    const url = await launcher.createLaunchUrl(user.id, language);
    await page.close();
    return url;
  },
  single: async (context, index, language) => {
    const page = await context.newPage();
    const user = playerFor(singlePlayer, index);
    const wallet = new WalletPage(page);
    const address = launchPage('single');
    await opens(address, (url) => wallet.open(url));
    await wallet.ensurePlayer(user);
    // A wallet that was entered in Settings belongs to its own server.
    await wallet.ensureBaseUrl(
      process.env.WALLET_URL
        ? new URL('/launch/igp/ogs', address).href
        : getEnvironment(requireEnv('TEST_ENV')).gameBaseUrl,
    );
    const url = await wallet.createLaunchUrl(user, singleGame, language);
    await page.close();
    return url;
  },
};

export function createLaunchUrl(
  type: LaunchType,
  context: BrowserContext,
  index: number,
  language: string,
): Promise<URL> {
  const url = directUrl(type);
  return url ? Promise.resolve(new URL(url)) : adapters[type](context, index, language);
}

/** Says in plain words that the launch page is out of reach, because every test needs it. */
async function opens(url: string, open: (url: string) => Promise<void>): Promise<void> {
  try {
    await open(url);
  } catch (error) {
    const reason = /net::(\w+)|Timeout/.exec((error as Error).message)?.[0] ?? '';
    throw new Error(
      `The launch page did not open: ${url.split(/[?#]/)[0]} (${reason}). ` +
        'Check the VPN and the environment, or enter a full game URL in Settings.',
      { cause: error },
    );
  }
}
