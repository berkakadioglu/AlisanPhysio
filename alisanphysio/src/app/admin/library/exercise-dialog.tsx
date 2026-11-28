"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { ExerciseCategory, LibraryExercise } from "@/lib/types";
import type { SavedLibraryEntry } from "@/lib/library-edit";
import { parseYouTubeId } from "@/lib/youtube";
import { categoryLabel } from "@/lib/i18n";
import { useI18n } from "@/app/i18n-provider";
import YouTubeEmbed from "@/components/youtube-embed";
import RichTextEditor from "@/components/rich-text-editor";
import { createLibraryExercise, deleteLibraryExercise, updateLibraryExercise } from "../library-actions";

const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base text-foreground shadow-sm outline-none transition placeholder:text-subtle-foreground focus:border-brand/40 focus:ring-2 focus:ring-brand/15 sm:text-sm";

const labelClass = "block text-sm font-medium text-foreground";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** The panel's tabbable controls, in order (hidden ones left out). */
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest("[hidden]") && el.getClientRects().length > 0,
  );
}

const noSubscribe = () => () => {};

/** Only id + name are read, so the library page's CategoryWithCount[] and the editor's ExerciseCategory[] both fit. */
export type DialogCategory = Pick<ExerciseCategory, "id" | "name">;

export interface ExerciseDialogProps {
  editing: LibraryExercise | "new";
  categories: readonly DialogCategory[];
  /** Cancel, Esc, the close button or a backdrop click. */
  onClose: () => void;
  /**
   * A save went through (the dialog is still open: the caller closes it).
   * `saved` is what an update wrote; null for a new entry. Called even if the
   * dialog was closed while saving, so the caller can still sync.
   */
  onSaved: (saved: SavedLibraryEntry | null) => void;
  /**
   * Offer Delete (the library page) and what follows a delete. Left out in the
   * programme editor: deleting would leave the rows linked to it orphaned.
   */
  onDeleted?: () => void;
  /** Puts focus back when the dialog closes (default: the element focused when it opened). */
  returnFocus?: () => void;
}

/**
 * The library's add / edit exercise dialog, used on /admin/library (incl. the
 * `?edit=` deep link) and from "Edit in library" in the programme editor.
 * A real modal: role="dialog" + aria-modal, labelled by its heading, focus
 * starts in the name field and Tab / Shift+Tab stay inside, Esc (also from
 * the coaching-text editor), the close button, Cancel and a backdrop click
 * close it, and focus returns to the opener. Esc never travels on to the
 * editor row behind it. Portalled to <body>, so no ancestor can trap it.
 */
export default function ExerciseDialog(props: ExerciseDialogProps) {
  // False on the server and while hydrating (a deep-linked dialog opens right after), true after.
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!inBrowser) return null;
  return createPortal(<DialogPanel {...props} />, document.body);
}

function DialogPanel({ editing, categories, onClose, onSaved, onDeleted, returnFocus }: ExerciseDialogProps) {
  const { t, lang } = useI18n();
  const titleId = useId();
  const nameId = useId();
  const urlId = useId();
  const urlHintId = useId();
  const catsLabelId = useId();
  const textLabelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const isNew = editing === "new";
  const existing = isNew ? null : editing;

  const [name, setName] = useState(existing?.name ?? "");
  const [youtubeUrl, setYoutubeUrl] = useState(existing?.youtube_url ?? "");
  const previewId = parseYouTubeId(youtubeUrl);
  const [defaultInstructions, setDefaultInstructions] = useState(existing?.default_instructions ?? "");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(existing?.category_ids ?? []));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // The latest callbacks, for the open / close effect below.
  const latest = useRef({ onClose, returnFocus });
  useEffect(() => {
    latest.current = { onClose, returnFocus };
  });
  const mountedRef = useRef(false);
  // A backdrop press that also ends on the backdrop closes (not a text selection dragged out of the panel).
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    const field = nameRef.current;
    if (field) {
      field.focus();
      try {
        field.setSelectionRange(field.value.length, field.value.length);
      } catch {
        /* the caret stays where the browser put it */
      }
    }
    const body = document.body;
    const overflow = body.style.overflow;
    body.style.overflow = "hidden";

    // The direction of the last Tab, for pulling escaped focus back in.
    let backwards = false;
    // Focus on the page behind (e.g. <body>): the panel's own handler can't see the key.
    function onDocumentKeyDown(e: KeyboardEvent) {
      if (e.key === "Tab") backwards = e.shiftKey;
      const panel = panelRef.current;
      if (!panel || e.defaultPrevented) return;
      const focused = document.activeElement;
      if (focused instanceof Node && panel.contains(focused)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        latest.current.onClose();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const items = focusables(panel);
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    }
    // Safari's default Tab only visits text fields, so it can pass the trap's
    // last button and leave the dialog: focus landing behind it comes back in.
    function onFocusIn(e: FocusEvent) {
      const panel = panelRef.current;
      if (!panel || !(e.target instanceof Node) || panel.contains(e.target)) return;
      const items = focusables(panel);
      ((backwards ? items[items.length - 1] : items[0]) ?? panel).focus();
    }
    document.addEventListener("keydown", onDocumentKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("keydown", onDocumentKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      body.style.overflow = overflow;
      const back = latest.current.returnFocus;
      if (back) back();
      else if (opener?.isConnected) opener.focus();
    };
  }, []);

  function onPanelKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      // A control inside that used Esc itself (or an IME composition) keeps it.
      if (e.defaultPrevented || e.nativeEvent.isComposing) return;
      // Only the dialog closes: the editor row behind it (React events bubble
      // along the component tree, portal or not) never sees this Esc.
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = focusables(panel);
    if (items.length === 0) {
      e.preventDefault();
      panel.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const focused = document.activeElement;
    if (e.shiftKey && (focused === first || focused === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && focused === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function toggleCat(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    const categoryIds = [...selected];
    let result: { ok: true; saved: SavedLibraryEntry | null } | { ok: false; error: string };
    try {
      if (existing) {
        const res = await updateLibraryExercise({
          id: existing.id,
          name,
          youtubeUrl,
          defaultInstructions,
          categoryIds,
        });
        result = res.ok ? { ok: true, saved: res.saved } : res;
      } else {
        const res = await createLibraryExercise({ name, youtubeUrl, defaultInstructions, categoryIds });
        result = res.ok ? { ok: true, saved: null } : res;
      }
    } catch {
      result = { ok: false, error: t(existing ? "lib.sync.updateError" : "lib.sync.addError") };
    }
    if (!result.ok) {
      if (mountedRef.current) {
        setError(result.error);
        setPending(false);
      }
      return;
    }
    onSaved(result.saved);
  }

  async function remove() {
    if (!existing || !onDeleted || pending) return;
    if (!confirm(t("lib.confirmDelete", { name: existing.name }))) return;
    setPending(true);
    let res: { ok: true } | { ok: false; error: string };
    try {
      res = await deleteLibraryExercise({ id: existing.id });
    } catch {
      res = { ok: false, error: t("lib.sync.updateError") };
    }
    if (res.ok) {
      onDeleted();
    } else if (mountedRef.current) {
      setError(res.error);
      setPending(false);
    }
  }

  const footerButton =
    "inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-scrim p-4 sm:items-center"
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
        pressedBackdrop.current = false;
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className="max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-md overflow-y-auto rounded-2xl bg-surface p-6 text-foreground shadow-lift outline-none sm:p-7"
      >
        <form onSubmit={save} noValidate>
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="min-w-0 font-display text-xl font-bold leading-tight text-foreground">
              {isNew ? t("lib.newHeading") : t("lib.editHeading")}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("sd.close")}
              title={t("sd.close")}
              className="-mr-2 -mt-2 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-muted-foreground transition hover:bg-pill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={nameId} className={labelClass}>
                {t("lib.name")}
              </label>
              <input
                ref={nameRef}
                id={nameId}
                type="text"
                autoComplete="off"
                enterKeyHint="done"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                placeholder="Goblet Squat"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={urlId} className={labelClass}>
                {t("lib.youtubeUrl")} <span className="text-subtle-foreground">{t("common.optional")}</span>
              </label>
              <input
                id={urlId}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                aria-describedby={!previewId && youtubeUrl.trim() !== "" ? urlHintId : undefined}
                className={inputClass}
                placeholder="https://youtu.be/…"
              />
            </div>

            {previewId ? (
              <div className="overflow-hidden rounded-xl shadow-soft">
                <YouTubeEmbed
                  key={previewId}
                  id={previewId}
                  title={name.trim() || t("lib.preview")}
                  playLabel={t("prog.playVideo", { name: name.trim() || t("lib.preview") })}
                />
              </div>
            ) : (
              youtubeUrl.trim() !== "" && (
                <p id={urlHintId} className="text-xs text-subtle-foreground">
                  {t("lib.enterValidUrl")}
                </p>
              )
            )}

            {/* Category multi-select */}
            <div className="space-y-1.5">
              <span id={catsLabelId} className={labelClass}>
                {t("cat.assignLabel")} <span className="text-subtle-foreground">{t("common.optional")}</span>
              </span>
              {categories.length === 0 ? (
                <p className="text-xs text-subtle-foreground">{t("cat.assignHint")}</p>
              ) : (
                <div role="group" aria-labelledby={catsLabelId} className="flex flex-wrap gap-1.5">
                  {categories.map((c) => {
                    const on = selected.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleCat(c.id)}
                        className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                          on
                            ? "border-transparent bg-brand-solid text-brand-solid-fg"
                            : "border-border bg-surface text-muted-foreground hover:border-brand/40 hover:text-foreground"
                        }`}
                      >
                        {categoryLabel(lang, c)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Not a <label>: the editor's toolbar buttons would capture label clicks. */}
            <div className="space-y-1.5">
              <span id={textLabelId} className={labelClass}>
                {t("lib.defaultInstructions")} <span className="text-subtle-foreground">{t("common.optional")}</span>
              </span>
              <RichTextEditor
                value={defaultInstructions}
                onChange={setDefaultInstructions}
                ariaLabel={t("lib.defaultInstructions")}
                placeholder={t("lib.defaultInstructionsPlaceholder")}
                minRows={4}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger">
                {error}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            {existing && onDeleted && (
              <button
                type="button"
                onClick={() => void remove()}
                disabled={pending}
                className={`${footerButton} -ml-1 px-3 text-danger hover:bg-danger-tint`}
              >
                {t("common.delete")}
              </button>
            )}
            <div className="ml-auto flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className={`${footerButton} px-4 text-muted-foreground hover:bg-pill hover:text-foreground`}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                disabled={pending}
                className={`${footerButton} bg-brand-solid px-4 font-semibold text-brand-solid-fg shadow-soft hover:bg-brand-solid-hover`}
              >
                {pending ? t("common.saving") : t("common.save")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
