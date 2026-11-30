import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { applyParams, i18nStrings, I18nKey, I18nParams, Language } from '../constants/i18n';

const STORAGE_KEY = 'app_language';

type I18nContextValue = {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: I18nKey, params?: I18nParams) => string;
};

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  setLanguage: () => {},
  t: (key, params) => applyParams(i18nStrings.en[key] || key, params),
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'en' || saved === 'sw') setLanguageState(saved);
      })
      .catch(() => {});
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    SecureStore.setItemAsync(STORAGE_KEY, lang).catch(() => {});
  }, []);

  const value = useMemo<I18nContextValue>(() => ({
    language,
    setLanguage,
    t: (key, params) => applyParams(i18nStrings[language][key] || i18nStrings.en[key] || key, params),
  }), [language, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
