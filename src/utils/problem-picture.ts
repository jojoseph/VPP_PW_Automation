import { test, type Locator, type Page, type TestInfo } from '@playwright/test';

/** The Test Runner app shows attachments with this start. The rest of the name is the caption. */
export const pictureName = 'problem: ';
const maxPictures = 4;
const maxMarked = 12;
/** Space around the marked items, so that a QA sees where they are. */
const margin = { x: 220, y: 130 };

const named = new Map<string, Locator>();

/**
 * Remembers the items that page objects name with describe(). An error holds only the name, and
 * the item is needed to mark it in the picture.
 */
export function rememberNames(page: Page): void {
  named.clear();
  const locators = Object.getPrototypeOf(page.locator('body')) as Locator & { remembers?: true };
  if (locators.remembers) return;
  const describe = locators.describe;
  locators.describe = function (this: Locator, name: string) {
    const locator = describe.call(this, name);
    named.set(name, locator);
    return locator;
  };
  locators.remembers = true;
}

/** The words in an error that can be seen on the page, such as a wrong price. */
export function wordsOf(error: string): string[] {
  const words = [
    // Items of a list that should be empty.
    ...error.matchAll(/^\+ {3}"(.+)",?$/gm),
    ...error.matchAll(/^Received[^:\n]*:\s*"(.+)"$/gm),
    ...error.matchAll(/(?:name: |getBy(?:Text|Label|Title|AltText)\()'([^']+)'/g),
  ].map((match) => match[1].replaceAll('\\"', '"').trim());
  return [...new Set(words)].slice(0, maxMarked);
}

/** Draws a red box around each item that can be seen, and returns the area that holds them. */
async function mark(items: Locator[]) {
  const boxes = [];
  const wait = { timeout: 1_000 };
  await items[Math.floor(items.length / 2)]
    ?.evaluate((element) => element.scrollIntoView({ block: 'center' }), undefined, wait)
    .catch(() => {});
  for (const item of items) {
    await item
      .evaluate(
        (element) => {
          const { style } = element as HTMLElement;
          style.outline = '4px solid #e00000';
          style.outlineOffset = '2px';
        },
        undefined,
        wait,
      )
      .catch(() => {});
    const box = await item.boundingBox(wait).catch(() => null);
    if (box) boxes.push(box);
  }
  return boxes;
}

async function unmark(items: Locator[]): Promise<void> {
  for (const item of items) {
    await item
      .evaluate(
        (element) => {
          (element as HTMLElement).style.outline = '';
          (element as HTMLElement).style.outlineOffset = '';
        },
        undefined,
        { timeout: 1_000 },
      )
      .catch(() => {});
  }
}

/** Attaches the area around the items, or the whole screen if none of them can be seen. */
async function photograph(
  page: Page,
  items: Locator[],
  caption: string,
  info: TestInfo,
): Promise<void> {
  if (info.attachments.filter(({ name }) => name.startsWith(pictureName)).length >= maxPictures) {
    return;
  }
  const boxes = await mark(items);
  const screen = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const seen = boxes.filter(
    ({ x, y, width, height }) =>
      x + width > 0 && y + height > 0 && x < screen.width && y < screen.height,
  );
  const left = Math.max(0, Math.min(...seen.map(({ x }) => x)) - margin.x);
  const top = Math.max(0, Math.min(...seen.map(({ y }) => y)) - margin.y);
  const right = Math.max(...seen.map(({ x, width }) => x + width)) + margin.x;
  const bottom = Math.max(...seen.map(({ y, height }) => y + height)) + margin.y;
  const clip = seen.length
    ? {
        x: left,
        y: top,
        width: Math.min(screen.width, right) - left,
        height: Math.min(screen.height, bottom) - top,
      }
    : undefined;
  const body = await page.screenshot({ clip, timeout: 10_000 });
  await unmark(items);
  await info.attach(`${pictureName}${caption}`, { body, contentType: 'image/png' });
}

/**
 * Takes a picture of a problem that a test found, with the items in red boxes. Use it in tests
 * that go on after a problem, because the page has changed when they fail at the end. Texts say
 * which of the items are wrong. Without them, all are.
 */
export async function showProblem(
  items: Locator,
  caption: string,
  texts?: string[],
): Promise<void> {
  const all = await items.all();
  const shown = await Promise.all(all.map((item) => item.innerText().catch(() => '')));
  const wrong = texts ? all.filter((_, index) => texts.includes(shown[index].trim())) : all;
  await photograph(items.page(), wrong.slice(0, maxMarked), caption, test.info()).catch(() => {});
}

/** Takes a picture when a test has failed, with the item that the error is about in a red box. */
export async function pictureOfFailure(page: Page, info: TestInfo): Promise<void> {
  if (info.status === info.expectedStatus || info.status === 'interrupted') return;
  if (page.isClosed() || page.url() === 'about:blank') return;
  // The test took its own pictures while the problem was on the screen.
  if (info.attachments.some(({ name }) => name.startsWith(pictureName))) return;
  const error = info.errors.map(({ message }) => message ?? '').join('\n');
  const plain = error.replace(/\u001b\[\d+m/g, '');
  const name = /(?:^Locator:\s+|waiting for )([^\n]+?)\s*$/m.exec(plain)?.[1];
  const item = name && named.get(name);
  const items: Locator[] = [];
  if (
    item &&
    (await item
      .first()
      .isVisible()
      .catch(() => false))
  )
    items.push(item.first());
  for (const word of items.length ? [] : wordsOf(plain)) {
    // The page may show a text in capitals that it holds in small letters.
    const text = new RegExp(`^\\s*${RegExp.escape(word)}\\s*$`, 'i');
    for (const frame of page.frames()) {
      const found = frame.getByText(text).filter({ visible: true }).first();
      if (await found.isVisible().catch(() => false)) {
        items.push(found);
        break;
      }
    }
  }
  const caption = items.length ? 'The place of the error' : 'The screen when the test stopped';
  await photograph(page, items, caption, info).catch(() => {});
}
