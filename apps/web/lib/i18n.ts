import { cookies } from "next/headers";
import en from "../dictionaries/en.json";
import ur from "../dictionaries/ur.json";
import {
  DEFAULT_LOCALE,
  flattenDictionary,
  isLocale,
  LOCALE_COOKIE,
  type Dictionary,
  type Locale,
} from "./i18n-config";

export * from "./i18n-config";

const dictionaries: Record<Locale, Dictionary> = {
  en: flattenDictionary(en),
  ur: flattenDictionary(ur),
};

/** Read the locale chosen by the proxy or the language switcher. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/**
 * English is the fallback for keys that have no Urdu translation yet, so a
 * partially translated dictionary never renders an empty label.
 */
export async function getDictionary(locale: Locale): Promise<Dictionary> {
  return locale === "en" ? dictionaries.en : { ...dictionaries.en, ...dictionaries.ur };
}
