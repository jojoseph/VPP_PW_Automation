import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { expectedMenu, type LobbyConfig } from '../utils/game-config';
import { isEnglish } from '../utils/language';
import { findCutText, readLines } from '../utils/screen-text';
import { step } from '../utils/step';

export interface MenuItem {
  category: string;
  displayName: string;
}

/** The Virtuals lobby. All of its content is inside an iframe. */
export class GameLobbyPage {
  readonly events: Locator;
  readonly gameTabs: Locator;
  /** The tabs of the opened game. They are hidden while the game is loading. */
  readonly subGameTabs: Locator;
  /** Errors that the app did not handle. */
  readonly scriptErrors: string[] = [];
  /** Sub games whose events the app has asked for. */
  private readonly requested = new Set<string>();
  readonly serverError: Locator;
  readonly sessionError: Locator;
  private readonly severed: Locator;
  private readonly app: FrameLocator;

  constructor(
    private readonly page: Page,
    private readonly language: string,
  ) {
    this.app = page.frameLocator('#appIframe');
    // The app has no roles or test IDs here, and its class names are generated.
    this.events = this.app.locator('[id^="gameEventTab_"]').describe('the events');
    this.gameTabs = this.app.locator('[id^="gameCategoryTab_"]').describe('the game tiles');
    this.subGameTabs = this.app.locator(
      '#gameSubTabContainer > :is([id^="gamesubTab_"], :has(> [id$="_card"]))',
    );
    page.on('request', (request) => {
      const id = /\/channel\/([^/]+)\/nextEvents/.exec(request.url())?.[1];
      if (id) this.requested.add(decodeURIComponent(id));
    });
    page.on('pageerror', (error) => this.scriptErrors.push(error.message));
    this.severed = page.getByText('your connection to this game has been severed');
    this.serverError = this.app
      .getByText('Internal Server Error')
      .describe('the server error page');
    // The error box is a second iframe inside the app's iframe.
    this.sessionError = this.app
      .frameLocator('iframe[srcdoc]')
      .getByRole('heading', { name: 'An Error has occurred' })
      .describe('the error box');
  }

  /** Pass an empty symbol when the balance should have no currency symbol. */
  balance(symbol: string): Locator {
    const sign = RegExp.escape(symbol);
    // Other languages can write 1.234,50 £. LANG_003 checks the format.
    const amount = isEnglish(this.language)
      ? `${sign}\\s*[\\d,]+\\.\\d{2}`
      : `(?:${sign})?\\s*[\\d.,\\s]*\\d[.,]\\d{2}\\s*(?:${sign})?`;
    return this.app
      .getByText(new RegExp(`^\\s*${amount}\\s*$`))
      .first()
      .describe('the balance');
  }

  /** The lines of text on the screen. */
  async readTexts(): Promise<string[]> {
    return readLines(this.app.locator('body'));
  }

  /** The slip has its own part of the page once it holds a bet. */
  async readSlipTexts(): Promise<string[]> {
    return readLines(this.app.locator('#betslipModalContainer'));
  }

  async findCutTexts(): Promise<string[]> {
    return findCutText(this.app.locator('body'), '#help_button, #settings_button');
  }

  @step('Open the launch link')
  async launch(url: URL): Promise<void> {
    // The "load" event can take over 20 seconds, so tests wait for visible content instead.
    await this.page.goto(url.href, { waitUntil: 'domcontentloaded' });
  }

  /** Launches, and returns the menu that the backend configuration asks for. */
  async launchAndReadConfig(url: URL): Promise<string[]> {
    return expectedMenu((await this.launchAndReadLobby(url)).config.games);
  }

  /** Launches, and returns the configuration and the server it came from. */
  async launchAndReadLobby(url: URL): Promise<{ config: LobbyConfig; server: string }> {
    const response = this.page.waitForResponse(/\/bms-logic\/embed\/v1\/config/, {
      timeout: 60_000,
    });
    await this.launch(url);
    const answer = await response;
    return { config: (await answer.json()) as LobbyConfig, server: new URL(answer.url()).origin };
  }

  async listGames(): Promise<MenuItem[]> {
    return this.gameTabs.evaluateAll((tabs) =>
      tabs.map((tab) => ({
        category: tab.querySelector('img')?.alt ?? '',
        displayName: tab.lastElementChild?.textContent?.trim() ?? '',
      })),
    );
  }

  /** Games whose icon is missing or did not load. */
  async tilesWithoutIcon(): Promise<string[]> {
    return this.gameTabs.evaluateAll((tabs) =>
      tabs
        .filter((tab) => !tab.querySelector('img')?.naturalWidth)
        .map((tab) => tab.lastElementChild?.textContent ?? ''),
    );
  }

  @step('Open the game {0}')
  async openGame(category: string): Promise<void> {
    // The lobby ignores a second click within about 0.3 seconds, and shows no sign when it is ready.
    await this.page.waitForTimeout(500);
    if (await this.severed.isVisible()) {
      throw new Error('The same player was opened in another browser, which ended this session.');
    }
    await this.gameTabs
      .filter({ has: this.page.locator(`img[alt="${category}"]`) })
      .click({ timeout: 10_000 });
  }

  /** Whether the server has events for each sub game. This does not use the screen. */
  async readFeeds(server: string, ids: string[]): Promise<Map<string, boolean>> {
    const feeds = await Promise.all(
      ids.map(async (id): Promise<[string, boolean]> => {
        const response = await this.page.request.get(
          `${server}/bms-logic/channel/${encodeURIComponent(id)}/nextEvents/9`,
        );
        const feed = response.ok()
          ? ((await response.json()) as { eventDetails?: unknown[] | null })
          : undefined;
        return [id, !!feed?.eventDetails?.length];
      }),
    );
    return new Map(feeds);
  }

  /** Whether the open game shows events of this sub game, and not those of another one. */
  async showsEvents(id: string, timeout: number): Promise<boolean> {
    try {
      await expect(this.events.first().describe('the first event')).toBeVisible({ timeout });
      return this.requested.has(id);
    } catch {
      return false;
    }
  }

  /** Opens one sub game of the open game. Returns false if its tab cannot be selected. */
  @step((index: number) => `Open sub game ${index + 1} from the left`)
  async openSubGame(index: number, timeout: number): Promise<boolean> {
    const tab = this.subGameTabs.nth(index);
    try {
      await this.page.waitForTimeout(500); // As in openGame.
      await tab.click({ timeout });
      // Events of the previous sub game can stay for a moment.
      await this.page.waitForTimeout(500);
      await expect(tab).toHaveClass(/\S\s+\S/, { timeout });
      return true;
    } catch {
      return false;
    }
  }

  /** Wording on the sub game tabs. The selected match game shows its teams instead. */
  async listSubGames(): Promise<string[]> {
    return (await this.subGameTabs.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  }

  /** Why the lobby can no longer be used, or an empty string. */
  async findCrash(): Promise<string> {
    if (await this.sessionError.isVisible()) return 'An error box is shown';
    if (await this.severed.isVisible()) return 'The session was ended by another browser';
    if (await this.serverError.isVisible()) return 'A server error is shown';
    if (!(await this.gameTabs.count())) return 'The menu is gone';
    return '';
  }

  /** The highlighted game. Only the selected tab has a second CSS class. */
  async selectedGame(): Promise<string | null> {
    return this.gameTabs.evaluateAll((tabs) => {
      const selected = tabs.filter((tab) => tab.classList.length > 1);
      return selected.length === 1 ? (selected[0].querySelector('img')?.alt ?? null) : null;
    });
  }
}
