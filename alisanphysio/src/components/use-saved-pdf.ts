"use client";

/**
 * The PDF of a saved programme or saved day, for one control: the tap in which
 * the browser goes to the export route, what became of it, the plain link when
 * nothing came for 25 s, and a word about an expired session before any of it
 * (else the tap would end on the login page).
 */
import { useCallback, useRef } from "react";
import { checkExportSession, newExportToken } from "@/lib/pdf-download";
import { fallbackExportUrl, inlineExportUrl, savedExportUrl, type SavedExportMode } from "@/lib/pdf-export-protocol";
import type { Lang } from "@/lib/i18n";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import { useExportWatch } from "./use-export-watch";

export interface SavedRecord {
  mode: SavedExportMode;
  id: string;
}

export function useSavedPdf() {
  const { t } = useI18n();
  const toast = useToast();
  const { state, start, dismiss } = useExportWatch();
  /** Result of the session probe started when the menu last opened. */
  const session = useRef<"unknown" | "ok" | "expired">("unknown");
  const probes = useRef(0);

  /** The menu opens: looks at the session while the coach picks a language (a second tap). */
  const probe = useCallback(() => {
    const id = ++probes.current;
    session.current = "unknown";
    void checkExportSession().then((ok) => {
      if (id === probes.current && ok !== null) session.current = ok ? "ok" : "expired";
    });
  }, []);

  /** False: the session is over, and that was said. */
  const signedIn = useCallback(() => {
    if (session.current !== "expired") return true;
    toast.error(t("export.sessionExpired"));
    return false;
  }, [toast, t]);

  /** A navigation inside the tap: no fetch, no blob, the server names the file. */
  function startSaved(action: "download" | "open-inline", { mode, id }: SavedRecord, lang: Lang) {
    const token = newExportToken();
    start({
      key: "pdf",
      token,
      url: action === "open-inline" ? inlineExportUrl(mode, id, lang, token) : savedExportUrl(mode, id, lang, token),
      fallback: { href: fallbackExportUrl(mode, id, lang), newTab: action !== "open-inline" },
    });
  }

  return { waiting: state.phase === "waiting", stalled: state.phase === "stalled" ? state.fallback : null, dismiss, probe, signedIn, startSaved };
}
