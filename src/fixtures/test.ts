import os from 'node:os';
import path from 'node:path';
import * as allure from 'allure-js-commons';
import modules from '../../tests/modules.json' with { type: 'json' };
import { describeLog, NetworkRecorder } from '../utils/network-log';
import { test as base } from '@playwright/test';
import { GameLobbyPage } from '../pages/GameLobbyPage';
import { LauncherPage } from '../pages/LauncherPage';
import { getEnvironment, requireEnv } from '../utils/env';
import type { LobbyConfig } from '../utils/game-config';
import { playerFor } from '../../test-data/player';

/** What was tested, for the Test Runner app and the pipeline summary. */
export interface AppInfo {
  version?: string;
  server?: string;
  launcher: string;
  browser: string;
  screen?: string;
  system: string;
  node: string;
  player: string;
  currency: string;
  jurisdiction: string;
}

interface Fixtures {
  /** Records the API calls of every test. */
  network: NetworkRecorder;
  /** A new, unused launch URL for every test. */
  launchUrl: URL;
  lobby: GameLobbyPage;
}

const launcherUrl = () =>
  process.env.LAUNCHER_URL || getEnvironment(requireEnv('TEST_ENV')).launcherUrl;

export const test = base.extend<Fixtures>({
  network: [
    async ({ context }, use, testInfo) => {
      const file = path.basename(testInfo.file, '.spec.ts');
      const isApi = path.basename(path.dirname(testInfo.file)) === 'api';
      const words = file.replaceAll('-', ' ');
      const name = words.charAt(0).toUpperCase() + words.slice(1);
      const module = isApi ? `API: ${name}` : name;
      await allure.epic(isApi ? 'API tests' : 'Game tests');
      await allure.feature(module);
      await allure.description((modules as Record<string, string>)[module] ?? '');

      const recorder = new NetworkRecorder(context);
      await use(recorder);
      const log = await recorder.finish();
      const text = describeLog(log);
      await testInfo.attach('API calls', { body: text, contentType: 'text/plain' });
      await testInfo.attach('network-log', {
        body: JSON.stringify(log),
        contentType: 'application/json',
      });
    },
    { auto: true },
  ],
  launchUrl: async ({ context }, use, testInfo) => {
    const page = await context.newPage();
    const player = playerFor(testInfo.parallelIndex);
    const launcher = new LauncherPage(page);
    await launcher.open(launcherUrl());
    await launcher.ensurePlayer(player);
    const url = await launcher.createLaunchUrl(player.id);
    await page.close();
    await use(url);
  },
  lobby: async ({ page, browser, viewport }, use, testInfo) => {
    const versions: Promise<Pick<AppInfo, 'version' | 'server'> | undefined>[] = [];
    page.on('response', (response) => {
      if (!/\/bms-logic\/embed\/v1\/config/.test(response.url()) || !response.ok()) return;
      const { origin } = new URL(response.url());
      versions.push(
        response.json().then(
          (config: LobbyConfig) => ({ version: config.vppVersion, server: origin }),
          () => undefined,
        ),
      );
    });
    await use(new GameLobbyPage(page));

    const [found] = (await Promise.all(versions)).filter((item) => !!item);
    const player = playerFor(testInfo.parallelIndex);
    const info: AppInfo = {
      ...found,
      launcher: launcherUrl().split(/[?#]/)[0],
      browser: `Chromium ${browser.version()}`,
      screen: viewport ? `${viewport.width} x ${viewport.height}` : undefined,
      system: `${os.version()} (${os.arch()})`,
      node: process.version,
      player: player.id,
      currency: player.currency,
      jurisdiction: player.jurisdiction,
    };
    await testInfo.attach('app-info', {
      body: JSON.stringify(info),
      contentType: 'application/json',
    });
  },
});

export { expect } from '@playwright/test';
