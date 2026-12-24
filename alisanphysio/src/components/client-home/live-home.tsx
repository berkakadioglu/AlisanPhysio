"use client";

/**
 * The client's home stays while something of it is open. An open page is asked
 * for again (use-fresh), and by then the program may be another one: a new
 * month, or a second program. The one with the open workout, or an open sheet,
 * goes on until that is closed; then the new one takes its place.
 */
import { useState } from "react";
import type { Lang } from "@/lib/i18n";
import type { ProgramPage } from "@/lib/program-home-data";
import ClientHome from "./client-home";

export default function LiveHome({ lang, base, page }: { lang: Lang; base: string; page: ProgramPage }) {
  const [shown, setShown] = useState(page);
  const [busy, setBusy] = useState(false);
  const same = shown.program?.id === page.program?.id;
  if (shown !== page && (same || !busy)) setShown(page);
  return <ClientHome key={shown.program?.id ?? "empty"} lang={lang} base={base} page={shown} onBusy={setBusy} />;
}
