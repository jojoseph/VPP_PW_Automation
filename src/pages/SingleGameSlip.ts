import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { anyVisible } from '../utils/any-visible';
import { phrase, readAmount } from '../utils/language';
import { labelOf, note, step } from '../utils/step';

/** One bet, as the slip shows it. */
export interface SlipBet {
  selection: string;
  market: string;
  /** Date, time and name of the event. */
  event: string;
  price: string;
  stake: number;
  /** Shown as Potential Winnings. It includes the stake. */
  payout: number;
}

/** One bet, as My Active Bets shows it. */
export interface ActiveBet {
  game: string;
  time: string;
  selection: string;
  market: string;
  event: string;
  price: string;
  cost: number;
  win: number;
  payout: number;
}

type Word = Parameters<typeof phrase<'single'>>[1];

/** The box with the tabs Betslip and My Active Bets. */
export class SingleGameSlip {
  /** The stake of every bet. A box without a stake is read-only until it is clicked. */
  readonly boxes: Locator;
  readonly tab: Locator;
  readonly activeTab: Locator;
  /** On narrow screens the slip is behind this bar. */
  readonly bar: Locator;
  /** Makes the slip small, or opens it again. */
  private readonly arrow: Locator;
  private readonly app: FrameLocator;

  constructor(
    page: Page,
    private readonly language: string,
  ) {
    this.app = page.frameLocator('#appIframe');
    this.tab = this.app.getByRole('tab').filter({ has: this.app.locator('#bet-slip-badge') });
    this.activeTab = this.tab.locator('xpath=following-sibling::button').describe('My Active Bets');
    this.bar = this.app
      .getByRole('button', { name: new RegExp(`^${phrase('single', 'betslip', language)}$`, 'i') })
      .describe('the bar Betslip');
    this.arrow = this.tab
      .locator('xpath=ancestor::*[@role="tablist"]/preceding::button[1]')
      .describe('the arrow of the slip');
    this.boxes = this.app
      .locator('.MuiInputBase-root input[type="text"]')
      .filter({ visible: true })
      .describe('the stakes');
  }

  message(key: Word): Locator {
    return this.app
      .getByText(new RegExp(phrase('single', key, this.language), 'i'))
      .filter({ visible: true })
      .first()
      .describe(`the message "${key}"`);
  }

  /** The number on a tab. It is empty or 0 without bets. */
  async count(tab = this.tab): Promise<number> {
    return Number((await tab.locator('.MuiBadge-badge').innerText()).trim() || 0);
  }

  private card(index: number): Locator {
    return this.boxes.nth(index).locator('xpath=ancestor::div[.//h3 and .//button][1]');
  }

  async read(): Promise<SlipBet[]> {
    const texts = await this.boxes.evaluateAll((boxes) =>
      boxes.map((box) => {
        let card = box.parentElement!;
        while (card.parentElement && !card.querySelector('h3')) card = card.parentElement;
        const read = (selector: string) =>
          [...card.querySelectorAll(selector)].map((item) =>
            (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
          );
        const spans = read('span').filter(Boolean);
        return {
          selection: read('h3').join(', '),
          market: spans[0] ?? '',
          event: spans.find((text) => /\d:\d\d/.test(text)) ?? '',
          price: read('h6')[0] ?? '',
          stake: (box as HTMLInputElement).value,
          payout: spans.at(-1) ?? '',
        };
      }),
    );
    return texts.map((bet) => ({
      ...bet,
      stake: readAmount(bet.stake),
      payout: readAmount(bet.payout),
    }));
  }

  /** The text of a stake box, exactly as it is shown. */
  shownStake(index = 0): Promise<string> {
    return this.boxes.nth(index).inputValue();
  }

  /** Types like a player does, because the slip checks every key. */
  @step(
    (value: string, index?: number) => `Type "${value}" as the stake of bet ${(index ?? 0) + 1}`,
  )
  async type(value: string, index = 0): Promise<void> {
    const box = this.boxes.nth(index);
    await box.click();
    await box.press('ControlOrMeta+A');
    await box.press('Delete');
    if (value) await box.pressSequentially(value);
  }

  @step('Paste "{0}" as the stake')
  async paste(value: string): Promise<void> {
    const box = this.boxes.first();
    await box.click();
    await box.press('ControlOrMeta+A');
    // This event is what a browser sends for Ctrl+V. The clipboard of the PC stays as it is.
    await box.evaluate((input: HTMLInputElement, text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      const isAllowed = input.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
      if (isAllowed) document.execCommand('insertText', false, text);
    }, value);
  }

  @step('Leave the stake box')
  async leave(): Promise<void> {
    await this.boxes.first().press('Tab');
  }

  /** Whether the stake box is marked as wrong. */
  async isWrong(index = 0): Promise<boolean> {
    return (await this.boxes.nth(index).getAttribute('aria-invalid')) === 'true';
  }

  /** The message of a wrong stake. It is shown while the mouse is on the red "i" in the box. */
  @step('Point at the red "i" in the stake box')
  async readProblem(index = 0): Promise<string> {
    const icon = this.boxes.nth(index).locator('xpath=../following-sibling::*').locator('svg');
    await icon.last().hover({ timeout: 5_000 });
    const message = this.app.getByRole('tooltip').describe('the message of the stake');
    await expect(message).toBeVisible();
    const text = (await message.innerText()).replace(/\s+/g, ' ').trim();
    await this.tab.hover();
    await expect(message).toBeHidden();
    return text;
  }

  @step((index: number) => `Remove bet ${index + 1} with its bin`)
  async remove(index: number): Promise<void> {
    const before = await this.boxes.count();
    await this.card(index).locator('button').first().click();
    await expect(this.boxes).toHaveCount(before - 1);
  }

  /** Chooses a price that is not on the slip yet. */
  async add(price: Locator): Promise<void> {
    const before = await this.boxes.count();
    await note(`Click the price ${await labelOf(price)}`);
    // A click is lost if the prices of the event are just being replaced.
    await expect(async () => {
      if ((await this.boxes.count()) === before) await price.click({ timeout: 5_000 });
      await expect(this.boxes).toHaveCount(before + 1, { timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
  }

  @step('Make the slip small with the arrow')
  async close(): Promise<void> {
    await this.arrow.click();
    await expect(this.boxes.first()).toBeHidden();
  }

  /** Opens the slip from the bar on a phone, from the other tab, or after it was made small. */
  @step('Open the Betslip')
  async open(): Promise<void> {
    if (await this.boxes.first().isVisible()) return;
    if (await this.bar.isVisible()) return this.bar.click();
    await this.tab.click();
    const isOpen = () => anyVisible(this.boxes.first(), this.message('slipEmpty'));
    await expect
      .poll(isOpen, { timeout: 2_000 })
      .toBe(true)
      .catch(() => this.arrow.click());
    await expect.poll(isOpen, 'The Betslip is open').toBe(true);
  }

  @step('Choose the tab My Active Bets')
  async openActive(): Promise<void> {
    await this.activeTab.click();
    await expect(this.activeTab).toHaveAttribute('aria-selected', 'true');
  }

  /** The bets under My Active Bets, from top to bottom. The tab must be open. */
  async readActive(): Promise<ActiveBet[]> {
    // An active-bet card is the one that carries a "Total Cost" line. That is the only reliable
    // mark: the betting board shows look-alike cards (sport image, event, odds) but no total cost.
    // The selection is the first h3, or the first h5 when there is no h3; the market is the last
    // h5. Amounts can be split across several spans, so they are read from the card's whole text.
    const cards = await this.activeTab.evaluate((tab: HTMLElement) => {
      const doc = tab.ownerDocument;
      const clean = (node: Node | null) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const costs = [...doc.querySelectorAll('span')].filter((span) =>
        /^total cost\b/i.test(clean(span)),
      );
      return costs.map((span) => {
        let card: HTMLElement = span;
        while (card.parentElement && !card.querySelector('img[alt$=" sport"]')) {
          card = card.parentElement;
        }
        const texts = (selector: string) =>
          [...card.querySelectorAll(selector)].map(clean).filter(Boolean);
        const spans = texts('span');
        const h3 = texts('h3');
        const h5 = texts('h5');
        return {
          game: spans[0] ?? '',
          time: texts('h6')[0] ?? '',
          selection: h3[0] ?? h5[0] ?? '',
          market: h5[h5.length - 1] ?? '',
          // American games name the event "Away @ Home", others "A vs B"; accept both.
          event: spans.find((text) => / vs | @ /i.test(text)) ?? '',
          text: clean(card),
        };
      });
    });
    // The spans join with no space between them, so the value is matched by its own characters and
    // not up to the next space: an odds token (digits, sign, dot or slash) or a money amount.
    const token = (text: string, label: string, pattern: string) =>
      new RegExp(`${label}\\s*:?\\s*(${pattern})`, 'i').exec(text)?.[1] ?? '';
    return cards.map(({ text, ...rest }) => ({
      ...rest,
      price: token(text, 'Odds', '[+-]?[\\d./]+'),
      cost: readAmount(token(text, 'Total Cost', '[£$]?[\\d.,]+')),
      win: readAmount(token(text, 'To win', '[£$]?[\\d.,]+')),
      payout: readAmount(token(text, 'Potential Winnings', '[£$]?[\\d.,]+')),
    }));
  }
}
