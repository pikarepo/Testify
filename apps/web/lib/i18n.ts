import en from '../dictionaries/en.json';
import { type Dictionary, flattenDictionary } from './i18n-config';

export * from './i18n-config';

const englishDictionary: Dictionary = flattenDictionary(en);

/** The web app ships English only. */
export async function getDictionary(): Promise<Dictionary> {
  return englishDictionary;
}
