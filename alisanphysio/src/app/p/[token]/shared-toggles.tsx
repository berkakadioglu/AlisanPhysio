"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { LANGS, setLangCookie, type Lang } from "@/lib/i18n";
import { setThemeCookie, type Theme } from "@/lib/theme";
import { useI18n } from "@/app/i18n-provider";

/**
 * Language + theme for the private link page: phone-sized (44 px) targets.
 * The language only changes the page's own words (labels, buttons); the
 * programme text is what Alişan wrote.
 */
export default function SharedToggles() {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function setLang(next: Lang) {
    if (next === lang) return;
    setLangCookie(next);
    startTransition(() => router.refresh());
  }

  function toggleTheme() {
    const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    setThemeCookie(next);
  }

  return (
    <div className="flex items-center gap-1.5">
      <div role="group" aria-label="Language / Dil" className="flex rounded-full border border-border bg-surface p-0.5">
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            disabled={pending}
            aria-pressed={l === lang}
            lang={l}
            className={`min-h-11 min-w-11 rounded-full px-2.5 text-xs font-bold uppercase tracking-wide transition disabled:cursor-wait disabled:opacity-60 ${
              l === lang ? "bg-brand-solid text-brand-solid-fg" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={t("theme.toggle")}
        title={t("theme.toggle")}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground transition hover:text-foreground"
      >
        <Moon className="h-4 w-4 dark:hidden" strokeWidth={2} aria-hidden />
        <Sun className="hidden h-4 w-4 dark:block" strokeWidth={2} aria-hidden />
      </button>
    </div>
  );
}
