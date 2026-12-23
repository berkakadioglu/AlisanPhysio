"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ExternalLink, FileDown, Loader2 } from "lucide-react";
import { LANGS, type Lang } from "@/lib/i18n";
import {
  exportAction,
  fallbackExportUrl,
  filenameFromDisposition,
  inlineExportUrl,
  savedExportUrl,
  type ExportRecordState,
  type SavedExportMode,
} from "@/lib/pdf-export-protocol";
import { checkExportSession, downloadBlob, newExportToken } from "@/lib/pdf-download";
import { pdfFileName, pdfKindFor } from "@/lib/pdf/file-name";
import { useExportDevice, useExportWatch } from "@/components/use-export-watch";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";

/** A single exercise as the editor holds it (strings ok — the server coerces). */
export interface ExportExercise {
  name: string;
  sets: number | string | null;
  reps: string | null;
  instructions: string | null;
  media_url: string | null;
  library_id: string | null;
}
export interface ExportDoc {
  title: string;
  /** Which fallback title the server uses when `title` is blank. */
  kind?: "program" | "template";
  notes: string | null;
  monthStart: string | null;
  clientName: string | null;
  days: { title: string; exercises: ExportExercise[] }[];
}

type SavedRecord = { mode: SavedExportMode; id: string };

type Props = {
  className?: string;
  /** Icon-only trigger (for dense rows / cards). */
  compact?: boolean;
  /** Which edge the dropdown aligns to (default "right"). Use "left" when the
   *  trigger sits near the left edge so the menu doesn't clip off-screen. */
  align?: "left" | "right";
  /** Not now (the editor is saving). */
  disabled?: boolean;
} & (
  | {
      /** The editor. */
      mode: "inline";
      /** A programme or a saved day. */
      kind: SavedExportMode;
      /** The saved record's id (null: never saved). */
      savedId: string | null;
      /** Edits the saved record does not have yet. */
      dirty: boolean;
      /** The editor's state as a document (the desktop snapshot export). */
      getDoc: () => ExportDoc;
      /** The editor's own save, for "Save and open PDF": null once saved and
       *  clean, else the error (the editor shows it), or "" while the editor
       *  asks something first. */
      save: () => Promise<string | null>;
    }
  | { mode: "program" | "template"; id: string }
);

/** A failed snapshot export, and whether it was an expired session. */
class ExportError extends Error {
  constructor(readonly sessionExpired: boolean) {
    super(sessionExpired ? "session expired" : "export failed");
  }
}

/**
 * "Save as PDF" — a tiny language chooser (independent of the UI language),
 * then the PDF, delivered as exportAction (src/lib/pdf-export-protocol.ts)
 * decides for this device and the record's state:
 *  - desktop, saved: navigate to the GET route inside the tap; the server's
 *    attachment + file name does the rest.
 *  - desktop, unsaved / never saved (the editor): POST the editor's state and
 *    download the blob, because the editor must never navigate away from
 *    unsaved work.
 *  - iPad / iPhone, saved: THIS tab navigates to the GET route without the
 *    download flag and shows the PDF inline (in-app browsers drop downloads
 *    and refuse new windows silently). Back returns here.
 *  - iPad / iPhone, unsaved: "Save and open PDF" runs the editor's own save,
 *    then opens as above. Never saved: "Save first to open the PDF."
 * Saved exports report back through a result cookie (a failure → the red
 * toast) and a 25 s watchdog offers "Didn't open? Open the PDF". When the menu
 * opens, a staff-session probe runs so an expired session ends in the red
 * toast rather than a login page.
 */
export default function ProgramExportButton(props: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const device = useExportDevice();
  const watch = useExportWatch();
  const [open, setOpen] = useState(false);
  /** The desktop snapshot, or the editor's save before an inline open. */
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  /** Result of the session probe started when the menu last opened. */
  const session = useRef<"unknown" | "ok" | "expired">("unknown");
  const probe = useRef(0);

  const record: SavedRecord | null =
    props.mode === "inline"
      ? props.savedId
        ? { mode: props.kind, id: props.savedId }
        : null
      : { mode: props.mode, id: props.id };
  const state: ExportRecordState = !record
    ? "never-saved"
    : props.mode === "inline" && props.dirty
      ? "unsaved"
      : "saved";
  const action = exportAction(device, state, props.mode === "inline" ? props.kind : props.mode);
  const busy = working || watch.state.phase === "waiting";
  const stalled = watch.state.phase === "stalled" ? watch.state.fallback : null;
  const { dismiss } = watch;

  useEffect(() => {
    if (!open && !stalled) return;
    function close() {
      setOpen(false);
      dismiss();
    }
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, stalled, dismiss]);

  function toggleMenu() {
    dismiss();
    if (!open) {
      // Probe the session while the coach picks a language (a second tap).
      const id = ++probe.current;
      session.current = "unknown";
      void checkExportSession().then((ok) => {
        if (id === probe.current && ok !== null) session.current = ok ? "ok" : "expired";
      });
    }
    setOpen((o) => !o);
  }

  /** The language tap. Synchronous up to the point the navigation starts. */
  function choose(lang: Lang) {
    setOpen(false);
    if (session.current === "expired") {
      toast.error(t("export.sessionExpired"));
      return;
    }
    switch (action) {
      case "download":
      case "open-inline":
        if (record) startSaved(action, record, lang);
        return;
      case "save-and-open":
        if (record) void saveAndOpen(record, lang);
        return;
      case "snapshot":
        void exportSnapshot(lang);
        return;
      case "save-first":
        return;
    }
  }

  /** A navigation inside the tap: no fetch, no blob, the server names the file. */
  function startSaved(action: "download" | "open-inline", target: SavedRecord, lang: Lang) {
    const token = newExportToken();
    watch.start({
      key: "pdf",
      token,
      url:
        action === "open-inline"
          ? inlineExportUrl(target.mode, target.id, lang, token)
          : savedExportUrl(target.mode, target.id, lang, token),
      fallback: { href: fallbackExportUrl(target.mode, target.id, lang), newTab: action !== "open-inline" },
    });
  }

  /** "Save and open PDF": the editor's own save, then this tab shows the saved PDF. */
  async function saveAndOpen(target: SavedRecord, lang: Lang) {
    if (props.mode !== "inline") return;
    setWorking(true);
    const error = await props.save();
    setWorking(false);
    // A failed save stays put: the editor shows its error.
    if (error === null) startSaved("open-inline", target, lang);
  }

  /** Desktop, unsaved editor: POST the editor's state, download the blob. */
  async function exportSnapshot(lang: Lang) {
    if (props.mode !== "inline") return;
    const doc = props.getDoc();
    setWorking(true);
    try {
      const res = await fetch("/admin/export/program", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...doc, lang }),
      });
      // An expired session is redirected to the login page (200 HTML) — that
      // must not be saved as a .pdf.
      const type = res.headers.get("content-type") ?? "";
      if (res.redirected) throw new ExportError(true);
      if (!res.ok || !type.startsWith("application/pdf")) throw new ExportError(false);

      const blob = await res.blob();
      const filename =
        filenameFromDisposition(res.headers.get("content-disposition")) ??
        pdfFileName({
          kind: pdfKindFor(doc.kind, doc.monthStart),
          lang,
          firstName: doc.clientName,
          monthStart: doc.monthStart,
          title: doc.title,
        }).unicode;
      downloadBlob(blob, filename);
    } catch (err) {
      const expired = err instanceof ExportError && err.sessionExpired;
      toast.error(t(expired ? "export.sessionExpired" : "export.failed"));
    } finally {
      setWorking(false);
    }
  }

  const compactClass =
    "flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-pill hover:text-brand disabled:cursor-not-allowed disabled:opacity-60";
  const fullClass =
    "inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand disabled:cursor-not-allowed disabled:opacity-60";
  const triggerClass = props.className ?? (props.compact ? compactClass : fullClass);
  const edge = props.align === "left" ? "left-0" : "right-0";
  const busyLabel = t(device === "apple-touch" ? "export.opening" : "export.generating");

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggleMenu}
        disabled={busy || props.disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy || undefined}
        aria-label={props.compact ? (busy ? busyLabel : t("export.pdf")) : undefined}
        title={props.compact ? t("export.pdf") : undefined}
        className={triggerClass}
        data-twa-pdf-button={busy ? "busy" : "idle"}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <FileDown className="h-4 w-4" aria-hidden />
        )}
        {!props.compact && (busy ? busyLabel : t("export.pdf"))}
        {!props.compact && !busy && (
          <ChevronDown
            className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        )}
      </button>

      {open && (
        <ul
          role="menu"
          className={`absolute ${edge} z-30 mt-1.5 w-52 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-surface p-1.5 shadow-lift`}
          data-twa-pdf-menu={action}
        >
          {action === "save-first" && (
            <li className="px-3 pb-1.5 pt-1.5 text-sm text-muted-foreground" data-twa-pdf-save-first>
              {t("export.saveFirst")}
            </li>
          )}
          <li className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">
            {action === "save-and-open" ? t("export.saveAndOpen") : t("export.chooseLanguage")}
          </li>
          {LANGS.map((l) => (
            <li key={l} role="none">
              <button
                role="menuitem"
                type="button"
                onClick={() => choose(l)}
                disabled={action === "save-first"}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-foreground transition hover:bg-pill hover:text-brand disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-foreground"
              >
                {t(`lang.${l}`)}
              </button>
            </li>
          ))}
        </ul>
      )}

      {stalled && !open && (
        <div
          role="status"
          className={`absolute ${edge} z-30 mt-1.5 w-max max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-1.5 shadow-lift`}
          data-twa-pdf-fallback
        >
          <a
            href={stalled.href}
            target={stalled.newTab ? "_blank" : undefined}
            rel={stalled.newTab ? "noopener" : undefined}
            onClick={() => window.setTimeout(dismiss, 0)}
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-brand transition hover:bg-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <ExternalLink className="h-4 w-4 flex-none" aria-hidden />
            {t("export.fallback")}
          </a>
        </div>
      )}
    </div>
  );
}
