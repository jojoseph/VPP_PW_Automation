export const oddsFormats = ['AMERICAN', 'DECIMAL', 'FRACTIONAL'] as const;
export type OddsFormat = (typeof oddsFormats)[number];

const shapes: Record<OddsFormat, RegExp> = {
  AMERICAN: /^[+-]\d{3,}$/,
  DECIMAL: /^\d+\.\d{2}$/,
  FRACTIONAL: /^\d+\/\d+$/,
};
/** A price in any format. Also one with a currency sign, so that this mistake is reported. */
export const anyPrice = /^\s*(?:[+-]\d{3,}|[^\d\s+-]{0,4}\d+\.\d{2}|\d+\/\d+)\s*$/;

export const hasFormat = (price: string, format: OddsFormat): boolean => shapes[format].test(price);

/** What a stake of 1 wins, without the stake. The same for every format of one price. */
export function winOf(price: string): number {
  const fraction = /^(\d+)\/(\d+)$/.exec(price);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  if (shapes.AMERICAN.test(price)) {
    const value = Number(price);
    return value > 0 ? value / 100 : 100 / -value;
  }
  return Number(price.replace(/[^\d.]/g, '')) - 1;
}

/** Formats are rounded, so values may differ a little: by 0.01, or 3 percent. */
export function isSameValue(a: string, b: string): boolean {
  const [first, second] = [winOf(a), winOf(b)];
  return Math.abs(first - second) <= Math.max(0.011, first * 0.03);
}
