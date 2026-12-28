import type { FrameLocator, Locator, Page } from '@playwright/test';
import { expectedMenu, type BackendGame } from '../utils/game-config';

export interface MenuItem {
  category: string;
  displayName: string;
}

/** The Virtuals lobby. All of its content is inside an iframe. */
export class GameLobbyPage {
  readonly events: Locator;
  readonly gameTabs: Locator;
  readonly serverError: Locator;
  readonly sessionError: Locator;
  private readonly app: FrameLocator;

  constructor(private readonly page: Page) {
    this.app = page.frameLocator('#appIframe');
    // The app has no roles or test IDs here, and its class names are generated.
    this.events = this.app.locator('[id^="gameEventTab_"]');
    this.gameTabs = this.app.locator('[id^="gameCategoryTab_"]');
    this.serverError = this.app.getByText('Internal Server Error');
    // The error box is a second iframe inside the app's iframe.
    this.sessionError = this.app
      .frameLocator('iframe[srcdoc]')
      .getByRole('heading', { name: 'An Error has occurred' });
  }

  /** Pass an empty symbol when the balance should have no currency symbol. */
  balance(symbol: string): Locator {
    return this.app
      .getByText(new RegExp(`^\\s*${RegExp.escape(symbol)}\\s*[\\d,]+\\.\\d{2}\\s*$`))
      .first();
  }

  async launch(url: URL): Promise<void> {
    // The "load" event can take over 20 seconds, so tests wait for visible content instead.
    await this.page.goto(url.href, { waitUntil: 'domcontentloaded' });
  }

  /** Launches, and returns the menu that the backend configuration asks for. */
  async launchAndReadConfig(url: URL): Promise<string[]> {
    const response = this.page.waitForResponse(/\/bms-logic\/embed\/v1\/config/, {
      timeout: 30_000,
    });
    await this.launch(url);
    const config = (await (await response).json()) as { games: BackendGame[] };
    return expectedMenu(config.games);
  }

  async listGames(): Promise<MenuItem[]> {
    return this.gameTabs.evaluateAll((tabs) =>
      tabs.map((tab) => ({
        category: tab.querySelector('img')?.alt ?? '',
        displayName: tab.lastElementChild?.textContent?.trim() ?? '',
      })),
    );
  }

  async openGame(category: string): Promise<void> {
    // The lobby ignores a second click within about 0.3 seconds, and shows no sign when it is ready.
    await this.page.waitForTimeout(500);
    await this.gameTabs
      .filter({ has: this.page.locator(`img[alt="${category}"]`) })
      .click({ timeout: 10_000 });
  }

  /** The highlighted game. Only the selected tab has a second CSS class. */
  async selectedGame(): Promise<string | null> {
    return this.gameTabs.evaluateAll((tabs) => {
      const selected = tabs.filter((tab) => tab.classList.length > 1);
      return selected.length === 1 ? (selected[0].querySelector('img')?.alt ?? null) : null;
    });
  }
}
