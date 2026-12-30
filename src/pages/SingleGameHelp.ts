import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import type { RulesTable } from '../utils/game-rules';
import { phrase } from '../utils/language';
import type { OddsFormat } from '../utils/odds';
import { note, step } from '../utils/step';

export interface GuideText {
  title: string;
  text: string;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The guide (notice and tips), GAME RULES and SETTINGS of a single game. */
export class SingleGameHelp {
  readonly notice: Locator;
  readonly tip: Locator;
  readonly rules: Locator;
  readonly settings: Locator;
  readonly showVideo: Locator;
  readonly video: Locator;
  private readonly app: FrameLocator;

  constructor(
    private readonly page: Page,
    private readonly language: string,
  ) {
    this.app = page.frameLocator('#appIframe');
    const dialog = this.app.getByRole('dialog');
    const gotIt = this.app.getByRole('button', { name: this.exact('gotIt') });
    this.notice = dialog.filter({ has: gotIt }).describe('the Virtual Sports Notice');
    this.tip = this.app.getByRole('tooltip').filter({ has: gotIt }).describe('a tip of the guide');
    this.rules = dialog.filter({ has: this.app.locator('table') }).describe('the Help page');
    this.settings = dialog.filter({ has: this.app.locator('#AMERICAN') }).describe('the Settings');
    this.showVideo = this.app.locator('#settings-layout-show-video').describe('the Show video box');
    this.video = this.app.locator('#video-iframe').describe('the video');
  }

  private exact(key: 'gotIt' | 'howToPlay' | 'gameRules' | 'settings'): RegExp {
    return new RegExp(`^\\s*${phrase('single', key, this.language)}\\s*$`, 'i');
  }

  private async openMenu(key: 'howToPlay' | 'gameRules' | 'settings'): Promise<void> {
    await this.app.getByText(this.exact(key)).first().click();
  }

  /**
   * Makes the game believe that the player signs in for the first time, or has done so before.
   * Call it before the launch. A real new player would stay in the wallet that everyone shares.
   */
  @step((isFirst: boolean) =>
    isFirst
      ? 'Use a player who opens the game for the first time (simulated by the test)'
      : 'Use a player who has opened the game before (simulated by the test)',
  )
  async setFirstLogin(isFirst: boolean): Promise<void> {
    await this.page.routeWebSocket(/./, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((message) => {
        socket.send(
          typeof message === 'string'
            ? message.replace(/(firstLogin\\*":\\*")(?:true|false)/g, `$1${isFirst}`)
            : message,
        );
      });
    });
  }

  @step('Choose HOW TO PLAY')
  async openGuide(): Promise<void> {
    await this.openMenu('howToPlay');
    await expect(this.notice).toBeVisible();
  }

  @step('Read the notice')
  async readNotice(): Promise<GuideText> {
    await expect(this.notice).toBeVisible();
    return {
      title: oneLine(await this.notice.locator('h6').innerText()),
      text: oneLine(await this.notice.locator('p').innerText()),
    };
  }

  @step('Choose Got it on the notice')
  async acceptNotice(): Promise<void> {
    await this.notice.getByRole('button', { name: this.exact('gotIt') }).click();
  }

  @step('Choose X on the notice')
  async closeNotice(): Promise<void> {
    await this.notice.locator('button:has([data-testid="CloseIcon"])').click();
  }

  private tipNumber(number: number): Locator {
    return this.tip
      .filter({ hasText: new RegExp(`(?<!\\d)${number}\\D+6(?!\\d)`) })
      .describe(`tip ${number} of 6`);
  }

  @step('Read tip {0} of 6')
  async readTip(number: number): Promise<GuideText> {
    const tip = this.tipNumber(number);
    await expect(tip).toBeVisible();
    return {
      title: oneLine(await tip.locator('h3').innerText()),
      text: oneLine(await tip.locator('p').innerText()),
    };
  }

  @step('Choose Got it on tip {0}')
  async acceptTip(number: number): Promise<void> {
    await this.tipNumber(number)
      .getByRole('button', { name: this.exact('gotIt') })
      .click();
    // The next tip takes its place, and a quick second click could miss it.
    await expect(this.tipNumber(number)).toBeHidden();
  }

  @step('Choose X on tip {0}')
  async closeTip(number: number): Promise<void> {
    await this.tipNumber(number).locator('h3 + button').click();
  }

  @step('Choose GAME RULES')
  async openRules(): Promise<void> {
    await this.openMenu('gameRules');
    await expect(this.rules).toBeVisible();
  }

  @step('Close the Help page with X')
  async closeRules(): Promise<void> {
    await this.rules.locator('button:has([data-testid="CloseIcon"])').click();
  }

  async readRules(): Promise<{
    headings: string[];
    descriptions: Record<string, string>;
    terms: string[];
    stakes: RulesTable[];
    rtp: RulesTable[];
  }> {
    return this.rules.evaluate((page) => {
      const clean = (text?: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();
      const all = [...page.querySelectorAll('h6')];
      const tables = [...page.querySelectorAll('table')].map((table) => {
        const wide = table.querySelectorAll('thead th').length > 2;
        // The heading before a stake table is its own title. The game is the one before that.
        const before = all.filter(
          (item) => item.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        return {
          wide,
          game: clean(before.at(wide ? -2 : -1)?.textContent),
          rows: [...table.querySelectorAll('tbody tr')].map((row) => {
            const [market = '', ...values] = [...row.children].map((cell) =>
              clean(cell.textContent),
            );
            return { market, values };
          }),
        };
      });
      return {
        headings: all.map((item) => clean(item.textContent)).filter(Boolean),
        descriptions: Object.fromEntries(
          all.map((item) => [clean(item.textContent), clean(item.nextElementSibling?.textContent)]),
        ),
        terms: all
          .map((item) => clean(item.textContent).split(' – '))
          .filter((parts) => parts.length > 1)
          .map((parts) => parts.at(-1)!),
        stakes: tables.filter((table) => table.wide).map(({ game, rows }) => ({ game, rows })),
        rtp: tables.filter((table) => !table.wide).map(({ game, rows }) => ({ game, rows })),
      };
    });
  }

  @step('Choose SETTINGS')
  async openSettings(): Promise<void> {
    await this.openMenu('settings');
    await expect(this.settings).toBeVisible();
  }

  @step('Close the Settings with X')
  async closeSettings(): Promise<void> {
    await this.settings.getByRole('button').first().click();
    await expect(this.settings).toBeHidden();
  }

  odds(format: OddsFormat): Locator {
    return this.settings.locator(`#${format}`).describe(`the ${format} odds option`);
  }

  /** Opens the settings, chooses the odds and closes them. */
  @step('Choose {0} odds in the Settings')
  async chooseOdds(format: OddsFormat): Promise<void> {
    await this.openSettings();
    await note(`Choose ${format}`);
    await this.odds(format).check();
    await this.closeSettings();
  }

  @step('Set Show video to {0} in the Settings')
  async setVideo(isShown: boolean): Promise<void> {
    await this.openSettings();
    await note(`Turn Show video ${isShown ? 'on' : 'off'}`);
    await this.showVideo.setChecked(isShown);
    await this.closeSettings();
  }

  /** The codes of the offered languages, and which one is selected. */
  async readLanguages(): Promise<{ code: string; isSelected: boolean }[]> {
    return this.settings
      .locator('input[type="radio"]:not(#AMERICAN, #DECIMAL, #FRACTIONAL)')
      .evaluateAll((inputs) =>
        inputs.map((input) => ({
          code: (input as HTMLInputElement).value,
          isSelected: (input as HTMLInputElement).checked,
        })),
      );
  }

  @step('Choose the language {0}')
  async chooseLanguage(code: string): Promise<void> {
    await this.settings.locator(`[id="${code}"]`).check();
  }
}
