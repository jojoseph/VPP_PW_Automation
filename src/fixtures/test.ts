import os from 'node:os';
import path from 'node:path';
import * as allure from 'allure-js-commons';
import modules from '../../tests/modules.json' with { type: 'json' };
import { describeLog, NetworkRecorder } from '../utils/network-log';
import { test as base, type Page, type TestInfo } from '@playwright/test';
import { GameLobbyPage } from '../pages/GameLobbyPage';
import { SingleGamePage } from '../pages/SingleGamePage';
import { SingleGameCard } from '../pages/SingleGameCard';
import { SingleGameHelp } from '../pages/SingleGameHelp';
import { SingleGameHistory } from '../pages/SingleGameHistory';
import { SingleGameSlip } from '../pages/SingleGameSlip';
import { GameServer } from '../utils/game-server';
import { BetSlip } from '../pages/BetSlip';
import type { LobbyConfig } from '../utils/game-config';
import { defaultLanguage } from '../utils/language';
import { pictureOfFailure, rememberNames } from '../utils/problem-picture';
import {
  createLaunchUrl,
  directUrl,
  launchPage,
  launchTypeOf,
  type LaunchType,
} from '../utils/launch';
import { player, playerFor, singlePlayer } from '../../test-data/player';

/** What was tested, for the Test Runner app and the pipeline summary. */
export interface AppInfo {
  launch: LaunchType;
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
  /** Set by the configuration for each chosen language. */
  chosenLanguage: string;
  /** The language that the game is opened in. */
  language: string;
  /** Records the API calls of every test. */
  network: NetworkRecorder;
  /** A new, unused launch URL for every test. */
  launchUrl: URL;
  /** Multi Game Launch. */
  lobby: GameLobbyPage;
  slip: BetSlip;
  /** Single Game Launch. */
  game: SingleGamePage;
  /** Set to true in tests that read the notices. All other tests close them. */
  keepNotices: boolean;
  /** The guide, rules and settings of a single game. */
  help: SingleGameHelp;
  /** The markets and prices of the chosen event. */
  card: SingleGameCard;
  /** The bets on the slip of a single game, and My Active Bets. */
  bets: SingleGameSlip;
  history: SingleGameHistory;
  /** Stands between a single game and its server, to refuse, delay or change messages. */
  server: GameServer;
}

/** Reads the version while the game loads, and attaches what was tested. */
async function withAppInfo(
  page: Page,
  testInfo: TestInfo,
  browserVersion: string,
  run: () => Promise<void>,
): Promise<void> {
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
  await run();

  const [found] = (await Promise.all(versions)).filter((item) => !!item);
  const launch = launchTypeOf(testInfo.file);
  const index = testInfo.parallelIndex;
  const user =
    launch === 'single'
      ? { ...playerFor(singlePlayer, index), jurisdiction: singlePlayer.country }
      : playerFor(player, index);
  const direct = directUrl(launch);
  const screen = page.viewportSize();
  const info: AppInfo = {
    launch,
    ...found,
    launcher: direct
      ? `Full URL from Settings: ${direct.split(/[?#]/)[0]}`
      : launchPage(launch).split(/[?#]/)[0],
    browser: `Chromium ${browserVersion}`,
    screen: screen ? `${screen.width} x ${screen.height}` : undefined,
    system: `${os.version()} (${os.arch()})`,
    node: process.version,
    // A full URL has its own player, which is not known here.
    player: direct ? '' : user.id,
    currency: direct ? '' : user.currency,
    jurisdiction: direct ? '' : user.jurisdiction,
  };
  await testInfo.attach('app-info', {
    body: JSON.stringify(info),
    contentType: 'application/json',
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let started = false;

export const test = base.extend<Fixtures>({
  chosenLanguage: ['', { option: true }],
  language: async ({ chosenLanguage }, use, testInfo) => {
    const type = launchTypeOf(testInfo.file);
    const inUrl = directUrl(type) && new URL(directUrl(type)!).searchParams.get('language');
    await use(chosenLanguage || inUrl || defaultLanguage[type]);
  },
  network: [
    async ({ context }, use, testInfo) => {
      const file = path.basename(testInfo.file, '.spec.ts');
      const isApi = path.basename(path.dirname(testInfo.file)) === 'api';
      const launch = launchTypeOf(testInfo.file);
      const words = file.replaceAll('-', ' ');
      const name = words.charAt(0).toUpperCase() + words.slice(1);
      const module = isApi ? `API: ${name}` : name;
      await allure.epic(
        `${launch === 'single' ? 'Single' : 'Multi'} game launch: ${isApi ? 'API tests' : 'game tests'}`,
      );
      await allure.feature(module);
      await allure.description((modules as Record<string, string>)[module] ?? '');

      const recorder = new NetworkRecorder(context, launch);
      await use(recorder);
      const log = await recorder.finish();
      const text = describeLog(log);
      await testInfo.attach('API calls', { body: text, contentType: 'text/plain' });
      await testInfo.attach('network-log', {
        body: JSON.stringify(log),
        contentType: 'application/json',
      });
      const money = recorder.money.finish();
      if (money.length) {
        await testInfo.attach('bet-money', {
          body: JSON.stringify(money),
          contentType: 'application/json',
        });
      }
    },
    { auto: true },
  ],
  launchUrl: async ({ context, network, language }, use, testInfo) => {
    // QA stopped responding when several launches began together, so parallel tests take turns.
    if (!started) await wait(testInfo.parallelIndex * 2_000);
    started = true;
    const type = launchTypeOf(testInfo.file);
    // The Test Runner app leaves this step out of the steps to do by hand.
    const url = await base.step('Create a launch link', () =>
      createLaunchUrl(type, context, testInfo.parallelIndex, language),
    );
    network.expectLaunch(url);
    await use(url);
  },
  page: async ({ page }, use, testInfo) => {
    rememberNames(page);
    await use(page);
    await pictureOfFailure(page, testInfo);
  },
  slip: async ({ page, language }, use) => {
    await use(new BetSlip(page, language));
  },
  lobby: async ({ page, browser, language }, use, testInfo) => {
    await withAppInfo(page, testInfo, browser.version(), () =>
      use(new GameLobbyPage(page, language)),
    );
  },
  keepNotices: [false, { option: true }],
  help: async ({ page, language }, use) => {
    await use(new SingleGameHelp(page, language));
  },
  card: async ({ page }, use) => {
    await use(new SingleGameCard(page));
  },
  bets: async ({ page, language }, use) => {
    await use(new SingleGameSlip(page, language));
  },
  history: async ({ page, language }, use) => {
    await use(new SingleGameHistory(page, language));
  },
  server: async ({ page }, use) => {
    await use(await new GameServer(page).connect());
  },
  game: async ({ page, browser, language, keepNotices }, use, testInfo) => {
    const game = new SingleGamePage(page, language);
    if (!keepNotices) await game.closeNotices();
    await withAppInfo(page, testInfo, browser.version(), () => use(game));
  },
});

export { expect } from '@playwright/test';
