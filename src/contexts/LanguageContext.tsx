import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { translate } from '../i18n/translate';
import { getSetting, updateSettings, type LanguageCode } from '../services/settingsStore';

type TranslationParams = Record<string, string | number>;

const SUPPORTED_LANGUAGES: LanguageCode[] = ['de-DE', 'en-GB'];

interface LanguageContextValue {
  language: LanguageCode;
  languages: LanguageCode[];
  setLanguage: (language: LanguageCode) => void;
  t: (key: string, params?: TranslationParams) => string;
}

// Without a provider (QA harnesses) components still get German texts.
const LanguageContext = createContext<LanguageContextValue>({
  language: 'de-DE',
  languages: SUPPORTED_LANGUAGES,
  setLanguage: () => {},
  t: (key, params) => translate('de-DE', key, params),
});

function isLanguageCode(value: string | undefined): value is LanguageCode {
  return value === 'de-DE' || value === 'en-GB';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = getSetting('misc').language;
    return isLanguageCode(saved) ? saved : 'de-DE';
  });

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((nextLanguage: LanguageCode) => {
    setLanguageState(nextLanguage);
    updateSettings('misc', { language: nextLanguage });
  }, []);

  const t = useCallback(
    (key: string, params?: TranslationParams) => translate(language, key, params),
    [language],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language, languages: SUPPORTED_LANGUAGES, setLanguage, t }),
    [language, setLanguage, t],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useTranslation() {
  return useContext(LanguageContext).t;
}
