/** Locale constants shared by server and client code (no server-only imports). */
export const LOCALES = ['en', 'ur'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'locale';

export type Dictionary = Record<string, string>;

export function isLocale(value: string | undefined | null): value is Locale {
  return value === 'en' || value === 'ur';
}

export function localeDirection(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ur' ? 'rtl' : 'ltr';
}

/** BCP 47 value for <html lang>. */
export function localeHtmlLang(locale: Locale): string {
  return locale === 'ur' ? 'ur' : 'en';
}

export function localeLabel(locale: Locale): string {
  return locale === 'ur' ? 'اردو' : 'English';
}

export function flattenDictionary(source: unknown, prefix = ''): Dictionary {
  const result: Dictionary = {};
  if (!source || typeof source !== 'object') return result;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result[path] = value;
    else if (value && typeof value === 'object')
      Object.assign(result, flattenDictionary(value, path));
  }
  return result;
}
