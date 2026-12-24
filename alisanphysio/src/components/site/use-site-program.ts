"use client";

/**
 * A signed-in client's program on the public site, in the server's words, and
 * corrected once by what this phone knows of an unfinished workout (it may be
 * newer, or finished already). The strip, the big buttons and the menu say the
 * same: they share one answer. The code that reads the phone is only loaded
 * for a client, after the page is there.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { Lang } from "@/lib/i18n";
import type { SiteProgram, SiteProgramWords } from "@/lib/site-program";

/** Whose program, and what the server says about it. */
export interface OwnProgram {
  lang: Lang;
  client: string;
  program: SiteProgram;
  words: SiteProgramWords;
}

let answer: { of: OwnProgram["program"]; words: SiteProgramWords } | null = null;
/** How many places show it: the first one on a page asks, also when the client comes back to the page. */
let shownBy = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function ask({ lang, client, program }: Omit<OwnProgram, "words">) {
  import("@/components/workout/words-on-phone")
    .then(({ wordsOnPhone }) => {
      answer = { of: program, words: wordsOnPhone(lang, client, program, Date.now()) };
      for (const listener of listeners) listener();
    })
    // Without it the server's words stand.
    .catch(() => {});
}

export function useSiteProgram({ lang, client, program, words }: OwnProgram): SiteProgramWords {
  const found = useSyncExternalStore(subscribe, () => answer, () => null);
  useEffect(() => {
    if (shownBy++ === 0) ask({ lang, client, program });
    return () => void shownBy--;
  }, [lang, client, program]);
  // An answer about what an earlier page said is not about this one.
  return found?.of === program ? found.words : words;
}
