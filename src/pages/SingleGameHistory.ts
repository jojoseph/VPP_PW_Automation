import { expect, type FrameLocator, type Locator, type Page, type Request } from '@playwright/test';
import { phrase, readAmount } from '../utils/language';
import { step } from '../utils/step';

export interface HistoryBet {
  game: string;
  time: string;
  selection: string;
  market: string;
  won: number;
}

const isHistory = (request: Request) => /\/bet-history/.test(request.url());

/** The page HISTORY with its filters. */
export class SingleGameHistory {
  readonly bets: Locator;
  readonly title: Locator;
  readonly winnersOnly: Locator;
  readonly list: Locator;
  private readonly app: FrameLocator;
  /** Calls of the history that have no answer yet. One click can cause several. */
  private readonly loading = new Set<Request>();
  private lastAnswer = 0;

  constructor(
    private readonly page: Page,
    private readonly language: string,
  ) {
    this.app = page.frameLocator('#appIframe');
    page.on('request', (request) => {
      if (isHistory(request)) this.loading.add(request);
    });
    for (const end of ['requestfinished', 'requestfailed'] as const) {
      page.on(end as 'requestfinished', (request) => {
        if (this.loading.delete(request)) this.lastAnswer = Date.now();
      });
    }
    this.title = this.app
      .locator('h1')
      .filter({ hasText: /history/i })
      .describe('the title HISTORY');
    this.list = this.title.locator('xpath=ancestor::*[.//img or .//p][1]');
    this.bets = this.app.locator('img[alt$=" sport"]').describe('the bets in the history');
    this.winnersOnly = this.app
      .locator('input[type="checkbox"]')
      .last()
      .describe('Show Past Winning Bets');
  }

  private words(key: Parameters<typeof phrase<'single'>>[1]): RegExp {
    return new RegExp(`^\\s*${phrase('single', key, this.language)}\\s*$`, 'i');
  }

  message(key: 'historyEmpty' | 'historyNoMatch'): Locator {
    return this.app
      .getByText(new RegExp(phrase('single', key, this.language), 'i'))
      .describe('the message of an empty history');
  }

  @step('Open HISTORY with Show More')
  async open(): Promise<void> {
    await this.app.getByText(this.words('showMore')).click();
    await expect(this.title).toBeVisible();
    await this.settled();
  }

  /** Waits until the list has loaded: with bets, or with a message. */
  private async settled(): Promise<void> {
    await expect
      .poll(() => !this.loading.size && Date.now() - this.lastAnswer > 700, {
        message: 'The history has loaded',
        timeout: 20_000,
      })
      .toBe(true);
    await expect(
      this.bets.first().or(this.message('historyEmpty')).or(this.message('historyNoMatch')).first(),
    ).toBeVisible({ timeout: 20_000 });
  }

  @step('Go back with the arrow beside HISTORY')
  async back(): Promise<void> {
    await this.title.locator('xpath=preceding-sibling::button').click();
    await expect(this.title).toBeHidden();
  }

  async read(): Promise<HistoryBet[]> {
    const texts = await this.bets.evaluateAll((images) =>
      images.map((image) => {
        let card = image.parentElement!;
        while (card.parentElement && !card.querySelector('h5')) card = card.parentElement;
        // The amount is the last h3. A race bet has one h3 for each runner before it.
        while (card.parentElement && card.querySelectorAll('h3').length < 2) {
          card = card.parentElement;
        }
        const read = (selector: string) =>
          [...card.querySelectorAll(selector)].map((item) =>
            (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
          );
        const names = read('h3');
        return {
          game: read('span').filter(Boolean)[0] ?? '',
          time: read('h6')[0] ?? '',
          selection: names.slice(0, -1).join(', '),
          market: read('h5')[0] ?? '',
          won: names.at(-1) ?? '',
        };
      }),
    );
    return texts.map((bet) => ({ ...bet, won: readAmount(bet.won) }));
  }

  /** The filters under Game and Date are buttons that stay chosen. */
  filter(name: string | RegExp): Locator {
    return this.app.locator('.MuiChip-root').filter({ hasText: name }).first();
  }

  get gameFilters(): Locator {
    return this.app
      .getByText(/^game$/i)
      .locator('xpath=ancestor::div[.//*[contains(@class, "MuiChip-root")]][1]')
      .locator('.MuiChip-root');
  }

  @step((names: string[]) => `Choose the filter ${names.join(' and ')}, then Apply`)
  async applyFilters(names: string[], winnersOnly?: boolean): Promise<void> {
    for (const name of names) await this.filter(name).click();
    if (winnersOnly !== undefined) await this.winnersOnly.setChecked(winnersOnly, { force: true });
    await this.press('apply');
  }

  @step('Choose Clear all, then Apply')
  async clearFilters(): Promise<void> {
    await this.app.getByRole('button', { name: this.words('clearAll') }).click();
    await this.press('apply');
  }

  private async press(key: 'apply'): Promise<void> {
    const answer = this.page
      .waitForResponse(/\/bet-history/, { timeout: 8_000 })
      .catch(() => undefined);
    const button = this.app.getByRole('button', { name: this.words(key) });
    if (await button.isEnabled()) await button.click();
    await answer;
    await this.settled();
  }

  private card(index: number): Locator {
    return this.bets.nth(index).locator('xpath=ancestor::div[.//button][1]');
  }

  @step((index: number) => `Open or close bet ${index + 1} of the history with its arrow`)
  async toggle(index: number): Promise<void> {
    await this.card(index).locator('button').first().click();
  }

  /** The text of one bet, with its details when it is open. */
  async readCard(index: number): Promise<string> {
    return (await this.card(index).innerText()).replace(/\s+/g, ' ');
  }

  @step('Scroll to the end of the list')
  async loadMore(): Promise<void> {
    await this.bets.last().scrollIntoViewIfNeeded();
    await this.bets.last().hover();
    await this.page.mouse.wheel(0, 3_000);
  }
}
