import translations from './translations.json';
import { getSetting, type LanguageCode } from '../services/settingsStore';
import type { Translate } from '../types';

const DICTIONARIES = translations as Record<LanguageCode, Record<string, string>>;

export function translate(language: LanguageCode, key: string, params?: Record<string, string | number>): string {
  const template = DICTIONARIES[language]?.[key] ?? DICTIONARIES['en-GB']?.[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    return value === undefined ? `{${name}}` : String(value);
  });
}

/** Texts drawn outside React (the television in the model): the language stored by LanguageProvider. */
export const storedTranslate: Translate = (key, params) => translate(getSetting('misc').language, key, params);
