import { createContext, useCallback, useContext, useMemo, useState } from "react";

import { dictionaries, STORAGE_KEY } from "./messages.js";

const LanguageContext = createContext(null);

const readStored = () => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "sw" || saved === "en" ? saved : "en";
  } catch {
    return "en";
  }
};

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(readStored);

  const setLang = useCallback((next) => {
    setLangState((current) => {
      const value = next === "sw" ? "sw" : "en";
      try {
        window.localStorage.setItem(STORAGE_KEY, value);
      } catch {
        /* private mode: language just won't persist */
      }
      return value;
    });
  }, []);

  // t("Members") -> Kiswahili when the UI language is Swahili; unknown keys
  // render as-is (English), so partial coverage is always safe.
  const t = useCallback(
    (key) => {
      if (typeof key !== "string" || !key) return key;
      if (lang === "en") return key;
      return dictionaries[lang]?.[key] || dictionaries.en?.[key] || key;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) {
    // Outside the provider (tests, isolated mounts) behave as English.
    return { lang: "en", setLang: () => {}, t: (key) => key };
  }
  return context;
}

export default LanguageProvider;
