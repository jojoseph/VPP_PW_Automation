import { symbolOf } from '../../test-data/player';

export const oddsFormats = ['AMERICAN', 'DECIMAL', 'FRACTIONAL'] as const;
export type OddsFormat = (typeof oddsFormats)[number];

const shapes: Record<OddsFormat, RegExp> = {
  AMERICAN: /^[+-]\d{3,}$/,
  DECIMAL: /^\D*\d+\.\d{2}$/,
  FRACTIONAL: /^\d+\/\d+$/,
};
/** A price in any format. Decimal odds have a currency sign, such as $1.91. */
export const anyPrice = /^\s*(?:[+-]\d{3,}|[^\d\s+-]{0,4}\d+\.\d{2}|\d+\/\d+)\s*$/;

/** Decimal odds must have the sign or the code of the currency in the launch link. */
export function hasFormat(price: string, format: OddsFormat, currency: string): boolean {
  if (!shapes[format].test(price)) return false;
  if (format !== 'DECIMAL') return true;
  return [symbolOf(currency), currency].includes(price.replace(/[\d.]+$/, '').trim());
}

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
