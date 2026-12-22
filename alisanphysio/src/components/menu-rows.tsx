"use client";

/** The rows of a menu sheet that clients and staff share: language and appearance. */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { chooseLanguage } from "@/app/dashboard/actions";
import { LANGS, t, type Lang } from "@/lib/i18n";
import { applyThemeChoice, readThemeChoice, type ThemeChoice } from "@/lib/theme";

export const MENU_ROW = "flex min-h-[58px] w-full items-center gap-3 border-t border-border text-left text-base font-semibold text-foreground";
export const MENU_TAP = "focus-visible:outline-2 focus-visible:outline-brand";
const THEMES: ThemeChoice[] = ["light", "dark", "system"];
const LANGUAGE_NAME: Record<Lang, string> = { en: "English", tr: "Türkçe" };

export function LanguageRow({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  return (
    <div className={MENU_ROW}>
      <span className="flex-1">{t(lang, "account.language")}</span>
      <Choice
        label={t(lang, "account.language")}
        options={LANGS.map((l) => ({ value: l, label: LANGUAGE_NAME[l] }))}
        value={lang}
        busy={switching}
        onPick={(next) =>
          startSwitch(async () => {
            await chooseLanguage(next);
            router.refresh();
          })
        }
      />
    </div>
  );
}

export function AppearanceRow({ lang }: { lang: Lang }) {
  // A menu only ever opens with a tap, so the browser's cookie is there to read.
  const [theme, setTheme] = useState<ThemeChoice>(readThemeChoice);
  return (
    <div className={`${MENU_ROW} flex-wrap py-1.5`}>
      <span className="flex-1">{t(lang, "account.appearance")}</span>
      <Choice
        label={t(lang, "account.appearance")}
        options={THEMES.map((value) => ({ value, label: t(lang, `account.${value}`) }))}
        value={theme}
        onPick={(next) => {
          applyThemeChoice(next);
          setTheme(next);
        }}
      />
    </div>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  busy = false,
  onPick,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  busy?: boolean;
  onPick: (value: T) => void;
}) {
  return (
    <span role="group" aria-label={label} aria-busy={busy || undefined} className="inline-flex rounded-[14px] bg-pill p-[3px]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={busy}
          onClick={() => option.value !== value && onPick(option.value)}
          className={`min-h-11 rounded-[11px] px-3.5 text-[15px] font-semibold transition disabled:opacity-60 ${MENU_TAP} ${
            option.value === value ? "bg-brand-solid text-brand-solid-fg" : "text-muted-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}
