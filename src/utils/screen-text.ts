import type { Locator } from '@playwright/test';
import texts from '../../test-data/english-texts.json' with { type: 'json' };
import type { LaunchType } from './launch-type';

const same = texts.sameInBoth as Record<string, string[]>;
/** Leaves out amounts, numbers and signs, so that "To win: US$0.19" is compared as "to win". */
const simplify = (text: string) =>
  text
    .toLowerCase()
    .replace(/(?:us)?[$£€]/g, ' ')
    .replace(/[\d&.,:+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The known English texts among these lines, without those that the language shares. */
export function findEnglish(lines: string[], type: LaunchType, language: string): string[] {
  const shared = new Set((same[language] ?? []).map(simplify));
  const known = new Set(texts[type].map(simplify).filter((text) => !shared.has(text)));
  return [...new Set(lines.filter((line) => known.has(simplify(line))))];
}

/** Text that a player should never see, such as {0}, undefined or bet-slip.title. */
export const findTechnical = (lines: string[]): string[] => [
  ...new Set(
    lines.filter((line) =>
      /\bundefined\b|\bNaN\b|\bnull\b|\[object|\{+\w+\}+|^[a-z][\w-]*(\.[a-z][\w-]*)+$|^[A-Z]+(_[A-Z]+)+$/.test(
        line,
      ),
    ),
  ),
];

/** The lines of text that are shown. */
export const readLines = async (area: Locator): Promise<string[]> =>
  (await area.innerText())
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Text that is cut off by its own box, or that lies under one of the buttons. */
export async function findCutText(area: Locator, buttons: string): Promise<string[]> {
  return area.evaluate((root, selector) => {
    const icons = [...root.querySelectorAll(selector || ':not(*)')];
    const found = new Set<string>();
    for (const element of root.querySelectorAll<HTMLElement>('*')) {
      const own = [...element.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
      );
      if (!own || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(own);
      const text = range.getBoundingClientRect();
      if (!text.width) continue;
      const label = own.textContent!.trim();
      const { overflowX } = getComputedStyle(element);
      if (overflowX !== 'visible' && element.scrollWidth > element.clientWidth + 1) {
        found.add(`"${label}" is cut off`);
      }
      for (const icon of icons) {
        if (icon.contains(element) || element.contains(icon)) continue;
        const box = icon.getBoundingClientRect();
        const wide = Math.min(text.right, box.right) - Math.max(text.left, box.left);
        const high = Math.min(text.bottom, box.bottom) - Math.max(text.top, box.top);
        if (wide > 2 && high > 2) found.add(`"${label}" is covered by a button`);
      }
    }
    return [...found];
  }, buttons);
}
