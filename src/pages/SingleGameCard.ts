import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { anyPrice } from '../utils/odds';
import { labelOf, note, step } from '../utils/step';

export interface ShownPrice {
  market: string;
  /** The words beside the price, such as "Over 44.5". */
  selection: string;
  price: string;
}

export type RaceBet = 'Exacta' | 'Trifecta';

/** The three markets at the top of a US sport. They have no heading that opens and closes. */
const topMarkets = ['Spread', 'Money Line', 'Total Points'];
const collapse = 'contains(concat(" ", @class, " "), " MuiCollapse-root ")';

/** The card of the chosen event: its name, markets and prices. */
export class SingleGameCard {
  /** The column with the tiles, the video, the events and the card. */
  readonly column: Locator;
  readonly headings: Locator;
  /** Every price, also in Same Game Parlay, where it is a whole number. */
  readonly prices: Locator;
  private readonly app: FrameLocator;

  constructor(private readonly page: Page) {
    this.app = page.frameLocator('#appIframe');
    this.column = this.app
      .locator('.MuiGrid2-root:not(.MuiGrid2-container):has([data-selected])')
      .describe('the event card');
    this.headings = this.column
      .locator(`xpath=.//h6[ancestor::div[following-sibling::div[${collapse}]]]`)
      .describe('the market headings');
    this.prices = this.column.locator('h3').filter({ visible: true }).describe('the prices');
  }

  /** The line with the names of the teams, or of the race course. */
  get title(): Locator {
    return this.column
      .locator('h5, h6')
      .filter({ hasText: /\s(?:vs|@)\s|park|downs|course/i })
      .first()
      .describe('the name of the event');
  }

  private section(market: string): Locator {
    return this.headings
      .filter({ hasText: new RegExp(`^\\s*${RegExp.escape(market)}\\s*$`, 'i') })
      .locator(`xpath=ancestor::div[following-sibling::div[${collapse}]][1]`)
      .first();
  }

  /** The prices of one market. A US sport also shows three markets at the top. */
  async pricesOf(market: string): Promise<Locator> {
    const heading = this.section(market);
    if (await heading.count()) {
      await this.open(market);
      return heading
        .locator(`xpath=following-sibling::div[${collapse}][1]`)
        .locator('h3')
        .describe(`the prices of ${market}`);
    }
    const column = topMarkets.indexOf(market) + 1;
    if (!column) throw new Error(`The card has no market "${market}"`);
    // The price itself must be in the column. Another column can show the same price.
    const inColumn = `ancestor::div[count(./div) = 3][1]/div[${column}]//h3`;
    return this.column
      .locator(
        `xpath=.//h3[not(ancestor::*[${collapse}])][count(. | ${inColumn}) = count(${inColumn})]`,
      )
      .filter({ hasText: anyPrice })
      .describe(`the prices of ${market}`);
  }

  isOpen(market: string): Promise<boolean> {
    return this.section(market)
      .locator(`xpath=following-sibling::div[${collapse}][1]`)
      .evaluate((area) => area.getBoundingClientRect().height > 0);
  }

  @step('Open the market {0}')
  async open(market: string): Promise<void> {
    if (!(await this.isOpen(market))) await this.toggle(market);
    await expect.poll(() => this.isOpen(market), `${market} should open`).toBe(true);
  }

  @step('Click the heading {0}')
  async toggle(market: string): Promise<void> {
    await this.section(market).locator('h6').click();
  }

  async listHeadings(): Promise<string[]> {
    return (await this.headings.allInnerTexts()).map((text) => text.trim());
  }

  @step('Open every market')
  async openAll(): Promise<void> {
    for (const heading of await this.listHeadings()) await this.open(heading);
  }

  /** Every price that is open, with its market and the words beside it. */
  async readPrices(): Promise<ShownPrice[]> {
    return this.prices.evaluateAll((prices, top) => {
      const clean = (text?: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();
      return prices.map((price) => {
        const own = clean(price.textContent);
        const row = price.closest('tr');
        const area = price.closest('.MuiCollapse-root');
        let button = price.parentElement!;
        while (button.parentElement && !button.querySelector('svg')) button = button.parentElement;
        const words = [...button.querySelectorAll('span, h5')]
          .filter((item) => !item.querySelector('svg'))
          .map((item) => clean(item.textContent))
          .filter((text) => text && text !== own);
        if (row) {
          const cell = [...row.children].findIndex((item) => item.contains(price));
          const names = row.closest('table')!.querySelectorAll('th');
          return {
            market: clean(names[cell]?.textContent),
            selection: clean(row.querySelector('h6')?.textContent),
            price: own,
          };
        }
        if (area) {
          const heading = area.parentElement!.querySelector('h6');
          return { market: clean(heading?.textContent), selection: words.join(' '), price: own };
        }
        const line = button.parentElement!.parentElement!;
        const place = [...line.children].findIndex((item) => item.contains(price));
        const team = clean(line.previousElementSibling?.textContent);
        return {
          market: top[place] ?? '',
          selection: [team, ...words].filter(Boolean).join(' '),
          price: own,
        };
      });
    }, topMarkets);
  }

  /** Whether the price is coloured as chosen. */
  async isMarked(price: Locator): Promise<boolean> {
    // A price under the mouse has another colour.
    await this.page.mouse.move(0, 0);
    return price.evaluate((item) => {
      for (let area = item.parentElement, i = 0; area && i < 4; area = area.parentElement, i++) {
        const { backgroundColor } = getComputedStyle(area);
        const [red = 0, green = 0, blue = 0, alpha = 1] = (
          backgroundColor.match(/[\d.]+/g) ?? []
        ).map(Number);
        if (alpha > 0) return Math.min(red, green, blue) < 235;
      }
      return false;
    });
  }

  /** How many prices on the card are coloured as chosen. */
  async countMarked(): Promise<number> {
    let marked = 0;
    for (const price of await this.prices.all()) if (await this.isMarked(price)) marked++;
    return marked;
  }

  async choose(price: Locator): Promise<void> {
    const label = await labelOf(price);
    await note(`Click the price ${label}`);
    await price.click({ timeout: 10_000 });
  }

  /** Horse racing: Win/Place/Show, or Exacta and Trifecta. */
  @step('Choose the tab {0}')
  async openTab(name: 'Win/Place/Show' | RaceBet): Promise<void> {
    const tab = (text: RegExp) => this.column.getByRole('tab').filter({ hasText: text }).last();
    if (name === 'Win/Place/Show') await tab(/win\/place/i).click();
    else {
      const kind = tab(new RegExp(`^${name}$`, 'i'));
      if (!(await kind.isVisible())) await tab(/exa\/tri/i).click();
      await kind.click();
      await expect(kind).toHaveAttribute('aria-selected', 'true');
    }
  }

  /** The box 1st, 2nd or 3rd of a runner. */
  runner(number: number, place: number): Locator {
    return this.column
      .locator(`tr[id="${number}"] h3`)
      .nth(place - 1)
      .describe(`place ${place} of runner ${number}`);
  }

  @step('Choose runner {0} for place {1}')
  async chooseRunner(number: number, place: number): Promise<void> {
    await this.runner(number, place).click();
  }

  get clearRunners(): Locator {
    return this.column
      .getByRole('button', { name: /clear selections/i })
      .describe('the button Clear selections');
  }
}
