"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, Copy, ExternalLink, FileDown, Loader2, Share2, X } from "lucide-react";
import { LANGS, formatMonth, type Lang } from "@/lib/i18n";
import { pdfFileName } from "@/lib/pdf/file-name";
import {
  exportAction,
  exportDevice,
  fallbackExportUrl,
  inlineExportUrl,
  savedExportUrl,
  type ExportVariant,
} from "@/lib/pdf-export-protocol";
import { clientAddressUrl } from "@/lib/client-address";
import { copyText } from "@/lib/copy-text";
import { newExportToken } from "@/lib/pdf-download";
import { useExportWatch } from "@/components/use-export-watch";
import { displayLink, shareMessage, shareOrigin, shareUrl, whatsappUrl } from "@/lib/share-link";
import type { ShareState } from "@/lib/share-state";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import { newProgramShareLink, setProgramShare } from "./share-actions";

export interface ShareTarget {
  /** The saved programme (null: not saved yet, nothing to share). */
  programId: string | null;
  kind: "client" | "catalog";
  title: string;
  /** YYYY-MM-01 for a client's month. */
  monthStart: string | null;
  /** The client's name (only the first word is used). */
  clientName: string | null;
  /** The client's language: the default for the message and the PDFs. */
  defaultLang: Lang;
}

const noSubscribe = () => () => {};

/**
 * "Share": the link (a client's month: their own address, opened with their
 * password; else the private link: on/off, copy, preview, new link), the message for
 * WhatsApp / the share sheet / copying (EN or TR), and the phone and A4 PDFs
 * with their file names. In the programme editor's toolbar and on each
 * programme card of the client page. iPad (landscape, keyboard) first.
 */
export default function ShareButton({
  target,
  initial,
  dirty = false,
  saveForPdf,
  compact = false,
}: {
  target: ShareTarget;
  initial: ShareState;
  /** The editor has unsaved changes (the link and PDFs show the saved programme). */
  dirty?: boolean;
  /** The editor's own save: on an iPad / iPhone an unsaved editor saves before
   *  its PDF opens (null once saved, else the error). */
  saveForPdf?: () => Promise<string | null>;
  /** A small text button (programme cards) instead of the toolbar button. */
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ShareState>(initial);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-twa-share={state.enabled ? "on" : "off"}
        className={
          compact
            ? "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted-foreground transition hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            : "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        }
      >
        <Share2 className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden />
        {t("share.button")}
        {state.enabled && (
          <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden title={t("share.turnedOn")} />
        )}
      </button>
      {open && (
        <ShareDialog
          target={target}
          state={state}
          onState={setState}
          dirty={dirty}
          saveForPdf={saveForPdf}
          onClose={() => setOpen(false)}
          returnFocus={() => buttonRef.current?.focus()}
        />
      )}
    </>
  );
}

function ShareDialog(props: {
  target: ShareTarget;
  state: ShareState;
  onState: (state: ShareState) => void;
  dirty: boolean;
  saveForPdf?: () => Promise<string | null>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!inBrowser) return null;
  return createPortal(<Panel {...props} />, document.body);
}

/** Focusable controls inside the panel, in order. */
function focusables(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((el) => el.getClientRects().length > 0);
}

function Panel({
  target,
  state,
  onState,
  dirty,
  saveForPdf,
  onClose,
  returnFocus,
}: {
  target: ShareTarget;
  state: ShareState;
  onState: (state: ShareState) => void;
  dirty: boolean;
  saveForPdf?: () => Promise<string | null>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const titleId = useId();
  const switchLabelId = useId();
  const langLabelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [lang, setLang] = useState<Lang>(target.defaultLang);
  const [busy, setBusy] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [copied, setCopied] = useState(false);
  // The panel only renders in the browser (portal after hydration), so this is safe at render.
  // The share sheet exists only in some browsers (iPad Safari: yes).
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // The PDFs: navigations watched for their result (src/lib/pdf-download.ts).
  const watch = useExportWatch();
  const [savingPdf, setSavingPdf] = useState<ExportVariant | null>(null);
  const latest = useRef({ onClose, returnFocus });
  useEffect(() => {
    latest.current = { onClose, returnFocus };
  });

  // Open: focus inside, lock the page, trap Tab (Safari's Tab skips buttons by default, hence focusin too).
  useEffect(() => {
    closeRef.current?.focus();
    const body = document.body;
    const overflow = body.style.overflow;
    body.style.overflow = "hidden";
    let backwards = false;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Tab") backwards = e.shiftKey;
      const panel = panelRef.current;
      if (!panel || e.defaultPrevented) return;
      if (document.activeElement instanceof Node && panel.contains(document.activeElement)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        latest.current.onClose();
      }
    }
    function onFocusIn(e: FocusEvent) {
      const panel = panelRef.current;
      if (!panel || !(e.target instanceof Node) || panel.contains(e.target)) return;
      const items = focusables(panel);
      ((backwards ? items[items.length - 1] : items[0]) ?? panel).focus();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
      body.style.overflow = overflow;
      latest.current.returnFocus();
    };
  }, []);

  function onPanelKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      if (e.defaultPrevented || e.nativeEvent.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (confirmNew) setConfirmNew(false);
      else onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = focusables(panel);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const saved = target.programId !== null;
  const on = state.available && state.enabled && Boolean(state.token);
  // A client's month has an address of its own; the private link made before is
  // only still there to be switched off.
  const address =
    saved && target.kind === "client" && state.username && target.monthStart
      ? clientAddressUrl(state.username, target.monthStart, lang, window.location.origin)
      : null;
  const privateLink = on && state.token ? shareUrl(state.token, shareOrigin(window.location.origin)) : null;
  const link = address ?? privateLink;
  const message = link
    ? shareMessage({ lang, firstName: target.clientName, monthStart: target.monthStart, title: target.title, link })
    : null;
  const when = target.monthStart ? formatMonth(target.monthStart, lang) : target.title;
  const firstName = target.clientName?.trim().split(/\s+/)[0] ?? "";
  const fileName = (variant: "phone" | "a4") =>
    (target.kind === "client" && target.monthStart
      ? pdfFileName({ kind: "client", lang, firstName: target.clientName, monthStart: target.monthStart, variant })
      : pdfFileName({ kind: "catalog", lang, title: target.title, variant })
    ).unicode;

  async function toggle() {
    if (!target.programId || busy) return;
    setBusy(true);
    setConfirmNew(false);
    const res = await setProgramShare({ programId: target.programId, enabled: !on });
    setBusy(false);
    if (!res.ok) {
      if (res.needsMigration) onState({ ...state, available: false, token: null, enabled: false });
      toast.error(res.error);
      return;
    }
    onState({ ...state, available: true, token: res.token, enabled: res.enabled });
    setCopied(false);
    toast(res.enabled ? t("share.turnedOn") : t("share.turnedOff"));
  }

  async function makeNewLink() {
    if (!target.programId || busy) return;
    setBusy(true);
    const res = await newProgramShareLink({ programId: target.programId });
    setBusy(false);
    setConfirmNew(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    onState({ ...state, available: true, token: res.token, enabled: res.enabled });
    setCopied(false);
    toast(t("share.newLinkDone"));
  }

  async function copy(text: string, done: string) {
    if (await copyText(text)) {
      toast(done);
      return true;
    }
    toast.error(t("share.copyFailed"));
    return false;
  }

  async function shareSheet() {
    if (!message) return;
    try {
      await navigator.share({ text: message });
    } catch {
      /* dismissed */
    }
  }

  // The same rules as the "Save as PDF" button (exportAction): desktop
  // downloads the saved programme; an iPad / iPhone shows it inline in this
  // tab, saving the editor first when it has unsaved changes.
  const apple = exportDevice(navigator) === "apple-touch";
  const pdfAction = exportAction(apple ? "apple-touch" : "other", !saved ? "never-saved" : dirty ? "unsaved" : "saved", "share");
  const canSaveFirst = pdfAction !== "save-and-open" || Boolean(saveForPdf);
  const pdfBusy = savingPdf !== null || watch.state.phase === "waiting";
  const busyVariant = savingPdf ?? (watch.state.phase === "waiting" ? watch.state.key : null);
  const stalled = (variant: ExportVariant) =>
    watch.state.phase === "stalled" && watch.state.key === variant ? watch.state.fallback : null;
  const pdfLabel = (variant: ExportVariant) =>
    busyVariant === variant
      ? apple
        ? t("export.opening")
        : t("share.download")
      : pdfAction === "save-and-open"
        ? t("export.saveAndOpen")
        : apple
          ? t("export.open")
          : t("share.download");

  function pdf(variant: ExportVariant) {
    if (!target.programId) return;
    if (pdfAction === "download" || pdfAction === "open-inline") startSaved(pdfAction, target.programId, variant);
    else if (pdfAction === "save-and-open") void saveAndOpen(target.programId, variant);
  }

  /** A navigation inside the tap: no fetch, no blob. */
  function startSaved(action: "download" | "open-inline", id: string, variant: ExportVariant) {
    const token = newExportToken();
    watch.start({
      key: variant,
      token,
      url:
        action === "open-inline"
          ? inlineExportUrl("program", id, lang, token, variant)
          : savedExportUrl("program", id, lang, token, variant),
      fallback: { href: fallbackExportUrl("program", id, lang, variant), newTab: action !== "open-inline" },
    });
  }

  /** iPad / iPhone with unsaved edits: the editor's own save, then the saved PDF. */
  async function saveAndOpen(id: string, variant: ExportVariant) {
    if (!saveForPdf) return;
    setSavingPdf(variant);
    const error = await saveForPdf();
    setSavingPdf(null);
    // The editor's error box sits behind this dialog: say it here too.
    if (error !== null) toast.error(error);
    else startSaved("open-inline", id, variant);
  }

  const linkState = !state.available
    ? t("share.needsMigration")
    : on
      ? t("share.on")
      : state.token
        ? t("share.off")
        : t("share.never");

  const privateSwitch = (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p id={switchLabelId} className="text-[15px] font-bold text-foreground">
          {address ? t("share.oldLink") : t("share.link")}
        </p>
        <p className="mt-0.5 text-[13px] text-muted-foreground" data-twa-share-state>
          {linkState}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={switchLabelId}
        disabled={!saved || !state.available || busy}
        onClick={toggle}
        className="flex h-11 w-16 flex-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className={`flex h-[30px] w-[52px] items-center rounded-full p-[3px] transition ${on ? "justify-end bg-brand" : "justify-start bg-border"}`}>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface shadow">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden />}
          </span>
        </span>
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className="max-h-[92dvh] w-full max-w-[560px] overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-lift outline-none sm:rounded-2xl sm:p-6"
        data-twa-share-dialog
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-2xl font-extrabold leading-tight text-foreground">
              {t("share.title")}
            </h2>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              {[when, firstName].filter(Boolean).join(" · ")}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("share.close")}
            className="-mr-2 -mt-1 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-muted-foreground transition hover:bg-pill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {!saved && (
          <p role="status" className="mt-4 rounded-xl bg-[var(--warning-tint)] px-3.5 py-2.5 text-sm text-warning">
            {t("share.saveFirst")}
          </p>
        )}
        {saved && dirty && (
          <p role="status" className="mt-4 rounded-xl bg-[var(--warning-tint)] px-3.5 py-2.5 text-sm text-warning">
            {t("share.unsaved")}
          </p>
        )}

        {/* The link: the client's own address, or the private link */}
        <section className="mt-4 space-y-3 rounded-xl border border-border bg-background p-4" aria-labelledby={address ? `${titleId}-address` : switchLabelId}>
          {address ? (
            <p id={`${titleId}-address`} className="text-[15px] font-bold text-foreground">
              {t("share.address")}
            </p>
          ) : (
            privateSwitch
          )}

          {link && (
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <span
                  className="flex min-h-11 min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-border bg-surface px-3 font-mono text-[13px] text-foreground"
                  title={link}
                  data-twa-share-link
                >
                  <span className="truncate">{displayLink(link)}</span>
                </span>
                <button
                  type="button"
                  onClick={async () => setCopied(await copy(link, t("share.linkCopied")))}
                  className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-lg bg-brand-solid px-4 text-sm font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  {copied ? t("share.copied") : t("share.copy")}
                </button>
              </div>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{address ? t("share.addressNote") : t("share.anyone")}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {t("share.preview")} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  <span className="sr-only">{t("share.newTab")}</span>
                </a>
                {address ? null : !confirmNew ? (
                  <button
                    type="button"
                    onClick={() => setConfirmNew(true)}
                    disabled={busy}
                    className="inline-flex min-h-11 items-center text-sm font-bold text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50"
                  >
                    {t("share.newLink")}
                  </button>
                ) : (
                  <span role="group" aria-label={t("share.newLink")} className="flex flex-wrap items-center gap-2" data-twa-share-confirm>
                    <span className="text-[13px] font-semibold text-foreground">{t("share.newLinkWarn")}</span>
                    <button
                      type="button"
                      onClick={makeNewLink}
                      disabled={busy}
                      autoFocus
                      className="inline-flex min-h-11 items-center rounded-full bg-brand-solid px-3.5 text-sm font-semibold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-60"
                    >
                      {t("share.newLinkGo")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmNew(false)}
                      className="inline-flex min-h-11 items-center rounded-full border border-border px-3.5 text-sm font-semibold text-foreground transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      {t("common.cancel")}
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}
        </section>
        {address && state.token && (
          <section className="mt-3 rounded-xl border border-border p-4" aria-labelledby={switchLabelId} data-twa-old-link>
            {privateSwitch}
          </section>
        )}

        {/* Send */}
        <section className="mt-5 space-y-2.5" aria-labelledby={`${titleId}-send`}>
          <p id={`${titleId}-send`} className="text-[15px] font-bold text-foreground">
            {t("share.send")}
          </p>
          <p
            className={`whitespace-pre-line rounded-xl bg-pill p-3.5 text-sm leading-relaxed ${message ? "text-foreground" : "text-muted-foreground"}`}
            lang={lang}
            data-twa-share-message
          >
            {message ?? t("share.needsLink")}
          </p>
          <div className="flex items-center gap-3">
            <span id={langLabelId} className="text-[13px] text-muted-foreground">
              {t("share.msgLang")}
            </span>
            <div role="group" aria-labelledby={langLabelId} className="flex rounded-lg bg-pill p-0.5">
              {LANGS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={l === lang}
                  onClick={() => setLang(l)}
                  lang={l}
                  className={`min-h-11 min-w-12 rounded-md px-3 text-[13px] font-bold uppercase transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    l === lang ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:auto-cols-fr sm:grid-flow-col">
            {message ? (
              <a
                href={whatsappUrl(message)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand-solid px-4 text-[15px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                data-twa-share-whatsapp
              >
                <WhatsAppIcon className="h-4 w-4" />
                {t("share.whatsapp")}
                <span className="sr-only">{t("share.newTab")}</span>
              </a>
            ) : (
              <DisabledAction>{t("share.whatsapp")}</DisabledAction>
            )}
            {canShare && (
              <button
                type="button"
                onClick={shareSheet}
                disabled={!message}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-border bg-surface px-4 text-[15px] font-semibold text-foreground transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
                data-twa-share-sheet
              >
                {t("share.sheet")}
              </button>
            )}
            <button
              type="button"
              onClick={() => message && copy(message, t("share.textCopied"))}
              disabled={!message}
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-border bg-surface px-4 text-[15px] font-semibold text-foreground transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("share.copyText")}
            </button>
          </div>
        </section>

        {/* PDFs */}
        <section className="mt-5 space-y-2.5" aria-labelledby={`${titleId}-pdf`}>
          <p id={`${titleId}-pdf`} className="text-[15px] font-bold text-foreground">
            {t("share.pdf")}
          </p>
          {(["phone", "a4"] as const).map((variant) => {
            const fallback = stalled(variant);
            return (
              <div key={variant}>
                <div className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-2.5" data-twa-share-pdf={variant}>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-foreground">{t(variant === "phone" ? "share.phonePdf" : "share.a4Pdf")}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground" data-twa-file-name>
                      {fileName(variant)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => pdf(variant)}
                    disabled={pdfAction === "save-first" || !canSaveFirst || pdfBusy}
                    aria-busy={busyVariant === variant || undefined}
                    data-twa-share-pdf-action={pdfAction}
                    className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-lg border border-border px-3.5 text-sm font-bold text-foreground transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busyVariant === variant ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileDown className="h-4 w-4" aria-hidden />}
                    {pdfLabel(variant)}
                  </button>
                </div>
                {fallback && (
                  <p role="status" className="px-1 pt-1.5" data-twa-pdf-fallback>
                    <a
                      href={fallback.href}
                      target={fallback.newTab ? "_blank" : undefined}
                      rel={fallback.newTab ? "noopener" : undefined}
                      onClick={() => window.setTimeout(watch.dismiss, 0)}
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <ExternalLink className="h-4 w-4 flex-none" aria-hidden />
                      {t("export.fallback")}
                    </a>
                  </p>
                )}
              </div>
            );
          })}
          <p className="text-[13px] leading-relaxed text-muted-foreground">{link ? t("share.pdfButtonOn") : t("share.pdfButtonOff")}</p>
        </section>
      </div>
    </div>
  );
}

function DisabledAction({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      disabled
      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand-solid px-4 text-[15px] font-bold text-brand-solid-fg opacity-40"
    >
      <WhatsAppIcon className="h-4 w-4" />
      {children}
    </button>
  );
}
