import { test, type Locator } from '@playwright/test';

/**
 * Names a page action in plain words, so that a result shows what was done, and a QA can repeat
 * it by hand. {0} is the first value given to the action. A function can use parts of the values.
 */
export function step<Named extends unknown[]>(title: string | ((...args: Named) => string)) {
  return function <This, Args extends [...Named, ...unknown[]], Result>(
    action: (this: This, ...args: Args) => Promise<Result>,
  ) {
    return function (this: This, ...args: Args): Promise<Result> {
      const name =
        typeof title === 'function'
          ? title(...(args as unknown as Named))
          : title.replace(/\{(\d)\}/g, (_, index) => String(args[Number(index)]));
      return test.step(name, () => action.call(this, ...args));
    };
  };
}

/** Adds a line to the steps, for what the test chose itself, such as an event or a price. */
export const note = (text: string): Promise<void> => test.step(text, async () => {});

/** A price and the words around it, such as: -110 in "Eagles +2.5 -110". */
export async function labelOf(price: Locator): Promise<string> {
  return price
    .evaluate(
      (element) => {
        const read = (item: Element) => (item as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
        const own = read(element);
        for (let area = element.parentElement; area; area = area.parentElement) {
          const text = read(area);
          if (text.length > 60) break;
          if (text !== own) return `${own} in "${text}"`;
        }
        return own;
      },
      undefined,
      { timeout: 2_000 },
    )
    .catch(() => '');
}
