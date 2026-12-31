import languageList from '../../test-data/languages.json' with { type: 'json' };
import wording from '../../test-data/wording.json' with { type: 'json' };
import type { LaunchType } from './launch-type';

export const languages: { code: string; name: string }[] = languageList;

/** The language of a launch when none is chosen. Its words are used where a translation is missing. */
export const defaultLanguage = { multi: 'en-GB', single: 'en-US' } as const;

export const isEnglish = (code: string): boolean => code.startsWith('en');

/** The languages of this run, such as "es-ES,el-GR". Every test runs once in each. */
export function chosenLanguages(value = process.env.LANGUAGES ?? ''): string[] {
  const codes = [
    ...new Set(
      value
        .split(',')
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
  const unknown = codes.filter((code) => !languages.some((item) => item.code === code));
  if (unknown.length) {
    throw new Error(`Unknown language: ${unknown.join(', ')}. See test-data/languages.json.`);
  }
  return codes;
}

type Words<T extends LaunchType> = keyof (typeof wording)[T][(typeof defaultLanguage)[T] &
  keyof (typeof wording)[T]] &
  string;

/**
 * Matches a text of the game in the language or in English. So a missing translation does not
 * stop the other tests. The LANG tests report it. {0} and {{name}} match any text.
 */
export function phrase<T extends LaunchType>(type: T, key: Words<T>, language: string): string {
  const all = wording[type] as Record<string, Partial<Record<string, string>>>;
  const texts = [all[language]?.[key], all[defaultLanguage[type]][key]].filter((text) => !!text);
  const patterns = texts.map((text) =>
    text!
      .split(/\{+\w+\}+/)
      .map((part) => RegExp.escape(part))
      .join('.*'),
  );
  return `(?:${[...new Set(patterns)].join('|')})`;
}

/** Reads an amount in any language, such as 1,234.50 or 1.234,50 €. */
export function readAmount(text: string): number {
  const signs = text.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  // ".50" is half. The dot of "kr. 1,00" belongs to the currency.
  const digits = /^[.,]\d{1,2}$/.test(signs) ? `0${signs}` : signs.replace(/^[.,]+/, '');
  const decimals = /[.,](\d{1,2})$/.exec(digits)?.[1] ?? '';
  const whole = digits.slice(0, digits.length - (decimals ? decimals.length + 1 : 0));
  return Number(`${whole.replace(/\D/g, '')}.${decimals || 0}`);
}

/** What is wrong with the format of an amount, or an empty string. */
export function amountProblem(text: string, language: string, currency: string): string {
  const parts = new Intl.NumberFormat(language, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(1.5);
  const sign = parts.find((part) => part.type === 'currency')!.value;
  const decimal = parts.find((part) => part.type === 'decimal')!.value;
  const problems = [];
  if (!text.includes(sign) && !text.includes(currency)) {
    problems.push(`the currency (${sign} or ${currency}) is missing`);
  }
  const shown = /([.,])\d{2}(?!\d)/.exec(text)?.[1];
  if (shown !== decimal) problems.push(`the decimal sign should be "${decimal}"`);
  return problems.length ? `"${text.trim()}": ${problems.join(', and ')}` : '';
}
