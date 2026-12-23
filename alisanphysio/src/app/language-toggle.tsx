"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { chooseLanguage } from "@/app/dashboard/actions";
import { LANGS, type Lang } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

/** The server remembers the choice, then every server and client string
 *  renders again in the new language. */
export function useLanguageChoice() {
  const { lang } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Lang) {
    if (next === lang) return;
    startTransition(async () => {
      await chooseLanguage(next).catch(() => {});
      router.refresh();
    });
  }

  return { lang, pending, choose };
}

/** Small TR / EN segmented toggle. */
export default function LanguageToggle() {
  const { lang, pending, choose } = useLanguageChoice();

  return (
    <div className="inline-flex items-center rounded-full border border-border bg-surface p-0.5 text-xs font-semibold">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => choose(l)}
          disabled={pending}
          aria-pressed={l === lang}
          className={`rounded-full px-2.5 py-1 uppercase tracking-wide transition disabled:cursor-wait disabled:opacity-60 ${
            l === lang
              ? "bg-brand-solid text-brand-solid-fg shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
