import { Languages } from "lucide-react";

import { useTranslation } from "@/shared/i18n/LanguageContext";

// Compact EN/SW switch for the topbar — same visual weight as ThemeToggle.
export default function LanguageToggle() {
  const { lang, setLang } = useTranslation();
  const next = lang === "sw" ? "en" : "sw";

  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      title={lang === "sw" ? "Switch to English" : "Badilisha kwa Kiswahili"}
      aria-label={lang === "sw" ? "Switch to English" : "Badilisha kwa Kiswahili"}
      className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-black text-slate-500 transition hover:bg-slate-100 focus:outline-none dark:text-mist-muted dark:hover:bg-obsidian-card"
    >
      <Languages size={15} aria-hidden="true" />
      <span className="uppercase">{lang}</span>
    </button>
  );
}
