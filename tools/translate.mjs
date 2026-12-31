import { readFileSync } from 'node:fs';

/** The site's texts for unit tests, looked up like contexts/LanguageContext.tsx does. */
export const TEXTS = JSON.parse(readFileSync(new URL('../src/i18n/translations.json', import.meta.url), 'utf8'));
export const translate = language => (key, params) => {
  const text = TEXTS[language][key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (_, name) => params[name] === undefined ? `{${name}}` : String(params[name])) : text;
};
export const de = translate('de-DE');
export const en = translate('en-GB');
