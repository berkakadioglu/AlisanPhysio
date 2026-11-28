"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  BookPlus,
  Check,
  ChevronDown,
  GripVertical,
  Link2,
  Play,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { ExerciseCategory, LibraryExercise } from "@/lib/types";
import { programmesCount, savedDaysCount, type Lang } from "@/lib/i18n";
import { textSyncState } from "@/lib/library-sync";
import { richTextExcerpt } from "@/lib/rich-text";
import {
  effectiveVideoId,
  externalVideoUrl,
  normalizeYouTubeUrl,
  parseYouTubeId,
  youtubeThumb,
} from "@/lib/youtube";
import { useI18n } from "@/app/i18n-provider";
import YouTubeEmbed from "@/components/youtube-embed";
import RichTextEditor from "@/components/rich-text-editor";
import LibraryCombobox from "../library-combobox";
import type { ExerciseDraft } from "./drafts";
import {
  DOSE_PRESETS,
  displayDose,
  doseParts,
  doseText,
  foldSearch,
  parseDose,
  presetLabel,
  pressedPreset,
  singleLine,
  toggleSide,
  videoSource,
  writeDose,
} from "./dose";
import SetsPicker from "./sets-picker";
import { swapExercise, type SwapChoice } from "./swap";
import { revealGroupOf, revealInViewport, useRevealOnFocus } from "./reveal";
import { scopeKeyOf, videoFieldCopy, type RowScope } from "./video-field";

export type { RowScope };

/** How many programmes and saved days show an entry's library video. */
export type LibraryUsage = { programmes: number; savedDays: number };

/** What "Save to library" (coaching text) did, as Undo needs it. */
export interface TextSaveResult {
  previous: string | null;
  next: string;
  rows: { id: string; instructions: string | null }[];
  total: number;
  updated: number;
  kept: number;
}

/** Library writes a row can make right away (the list owns the server calls and the library overlay). */
export interface LibraryOps {
  /** Set the entry's video; resolves the URL it had before. */
  setVideo: (
    entry: LibraryExercise,
    url: string,
  ) => Promise<{ ok: true; previous: string | null } | { ok: false; error: string }>;
  /** Put an entry's previous video back (null = none). */
  restoreVideo: (entry: LibraryExercise, previous: string | null) => Promise<boolean>;
  usage: (entry: LibraryExercise) => Promise<LibraryUsage | null>;
  saveText: (entry: LibraryExercise, text: string) => Promise<({ ok: true } & TextSaveResult) | { ok: false; error: string }>;
  undoText: (entry: LibraryExercise, saved: TextSaveResult) => Promise<boolean>;
}

/** The inline line under the video field after a paste. */
type VideoNote =
  /** The library has a video: the new link waits for "Replace in library" / "Only this …". */
  | { kind: "pending"; url: string; usage: LibraryUsage | null }
  /** The link went to the library (first video, or replaced). */
  | {
      kind: "library";
      url: string;
      replaced: boolean;
      previousLibrary: string | null;
      previousOverride: string | null;
      usage: LibraryUsage | null;
    }
  /** The link is this row's own video. `fromLibrary`: it was moved here from the library. */
  | { kind: "here"; url: string; fromLibrary: boolean; previousLibrary: string | null; previousOverride: string | null };

type TextNote =
  | { kind: "saved"; result: TextSaveResult }
  | { kind: "replaced"; previous: string | null };

/** The hatched "no video" surface (tokens only, so it re-themes). */
export const HATCH =
  "border border-border bg-[repeating-linear-gradient(135deg,var(--pill)_0_5px,var(--surface)_5px_10px)]";

const inputClass =
  "w-full rounded-lg border border-border bg-surface px-3 text-base text-foreground shadow-sm outline-none transition placeholder:text-subtle-foreground focus:border-brand/40 focus:ring-2 focus:ring-brand/15 sm:text-sm";

/** The keep / use buttons of the inline choices (swap, text sync, video). */
const choiceBase =
  "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-wait disabled:opacity-60";
const choiceButton = `${choiceBase} border-border bg-surface text-foreground hover:border-brand/40 hover:text-brand`;
const choicePrimary = `${choiceBase} border-transparent bg-brand-solid text-brand-solid-fg hover:bg-brand-solid-hover`;

/** Small text-link buttons ("Use library video", "Edit in library"). */
const linkButton =
  "inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 font-semibold text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

/** One-tap preset and toggle buttons in the prescription. */
const presetButton =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold tabular-nums text-foreground shadow-sm transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 aria-pressed:border-transparent aria-pressed:bg-brand-solid aria-pressed:text-brand-solid-fg aria-pressed:hover:bg-brand-solid-hover";

const sectionLabel =
  "text-[11px] font-semibold uppercase tracking-wider text-subtle-foreground";

const fieldLabel = "block text-xs font-medium text-muted-foreground";

// aria-disabled (not `disabled`) on the move buttons: a button that becomes
// unavailable under focus (moved to the top / bottom) must keep focus.
const footerBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 aria-disabled:cursor-not-allowed aria-disabled:opacity-35 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground";

/** Whether the browser sizes a textarea to its content in CSS alone. */
function supportsFieldSizing() {
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content");
}

/**
 * The Reps/time field: one logical line that WRAPS, so a long prescription
 * ("8 reps hold for 3 sec each side · 3–5 sec hold") is fully readable when
 * the row is open. Enter never inserts a line break and pasted breaks become
 * spaces. It grows with its content (CSS field-sizing, or a measured height
 * where that isn't supported). It is always the free-form field: the presets
 * only write into it.
 */
function RepsField({
  id,
  value,
  placeholder,
  onChange,
  fieldRef,
}: {
  id: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  /** Receives the textarea (the row focuses it after Cmd/Ctrl+Enter). */
  fieldRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || supportsFieldSizing()) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    // Re-fit when the column's width changes (wrapping changes), not on our own height changes.
    let width = el.clientWidth;
    const ro =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (el.clientWidth === width) return;
            width = el.clientWidth;
            fit();
          });
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [value]);

  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        fieldRef?.(el);
      }}
      id={id}
      rows={1}
      value={value}
      onChange={(e) => onChange(singleLine(e.target.value))}
      onKeyDown={(e) => {
        // Plain Enter never adds a line; Cmd/Ctrl+Enter is the row's "next exercise".
        if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) e.preventDefault();
      }}
      autoComplete="off"
      enterKeyHint="done"
      placeholder={placeholder}
      className={`block min-h-11 resize-none overflow-hidden py-[11px] leading-5 [field-sizing:content] [overflow-wrap:anywhere] ${inputClass}`}
    />
  );
}

export interface HandleProps {
  ref: (el: HTMLElement | null) => void;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

/**
 * One exercise in the selected day. Collapsed it is a single line: drag
 * handle, index, video thumbnail (hatched when there's none), name + cue
 * excerpt, dose pill, chevron, with the interactive parts as siblings (no
 * nested buttons). Expanded it shows the exercise picker, the prescription
 * (sets 1–5 + "6+", the free-form reps / time field with rep and time
 * presets and an "Each side" toggle that write into it), the coaching cues
 * with their library direction (Save to library / Use library text), and the
 * video: a pasted link goes to the library when it has none, or waits for
 * "Replace in library" / "Only this …" when it has one ("Change video").
 * "Edit in library" opens the library's own edit dialog over the editor (the
 * list renders it, outside this row). Esc collapses the row, Cmd/Ctrl+Enter
 * opens the next one.
 */
export default function ExerciseRow({
  exercise,
  index,
  count,
  playNonce,
  duplicate,
  linked,
  library,
  categories,
  contentLang,
  scope = "programme",
  reorderHintId,
  dragging,
  sorting,
  itemRef,
  style,
  handleProps,
  onPatch,
  onToggle,
  onPlay,
  onMove,
  onRemove,
  onNext,
  libraryOps,
  autoFocusField = null,
  onAutoFocused,
  onAddToLibrary,
  addingToLibrary = false,
  onEditLibrary,
  libraryEditNonce = 0,
}: {
  exercise: ExerciseDraft;
  index: number;
  count: number;
  /** undefined = collapsed; 0 = open; > 0 = open and the video autoplays
   *  (a new number remounts the player so it plays again). */
  playNonce: number | undefined;
  duplicate: boolean;
  /** The linked library entry, when the row is linked and it still exists. */
  linked: LibraryExercise | undefined;
  library: LibraryExercise[];
  categories: ExerciseCategory[];
  /** The programme's language: what the presets and "Each side" write. */
  contentLang: Lang;
  scope?: RowScope;
  reorderHintId: string;
  dragging: boolean;
  /** A drag is in progress in this list (the other rows slide out of the way). */
  sorting: boolean;
  itemRef: (el: HTMLElement | null) => void;
  style: CSSProperties | undefined;
  handleProps: HandleProps;
  onPatch: (patch: Partial<ExerciseDraft>) => void;
  onToggle: () => void;
  onPlay: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  /** Cmd/Ctrl+Enter: collapse this row and open the next exercise. */
  onNext: () => void;
  libraryOps: LibraryOps;
  /** Focus this field once the row is open (set by Cmd/Ctrl+Enter on the previous row). */
  autoFocusField?: "name" | "reps" | null;
  onAutoFocused?: () => void;
  /** Save this unlinked row to the library as a new entry and link it. */
  onAddToLibrary?: () => void;
  addingToLibrary?: boolean;
  /** "Edit in library": open the library dialog for the linked entry; `returnFocus` runs when it closes. */
  onEditLibrary?: (entry: LibraryExercise, returnFocus: () => void) => void;
  /** Changes each time the linked entry is saved from that dialog: drops this row's library Undo notes. */
  libraryEditNonce?: number;
}) {
  const { t, lang } = useI18n();
  const uid = useId();
  const panelId = `${uid}-panel`;
  const nameId = `${uid}-name`;
  const setsLabelId = `${uid}-sets`;
  const repsId = `${uid}-reps`;
  const cuesLabelId = `${uid}-cues`;
  const overrideId = `${uid}-video`;
  const overrideHintId = `${uid}-video-hint`;
  const addHintId = `${uid}-add-hint`;
  const swapId = `${uid}-swap`;
  const textLineId = `${uid}-text-line`;
  const videoLineId = `${uid}-video-line`;
  /** After picking a different exercise: the edited text / own video to keep or replace. */
  const [swap, setSwap] = useState<SwapChoice | null>(null);
  const [videoDraft, setVideoDraft] = useState("");
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoNote, setVideoNote] = useState<VideoNote | null>(null);
  const [textNote, setTextNote] = useState<TextNote | null>(null);
  const [textBusy, setTextBusy] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const repsRef = useRef<HTMLTextAreaElement | null>(null);
  const videoGroupRef = useRef<HTMLElement>(null);
  const textGroupRef = useRef<HTMLDivElement>(null);
  // The row this component was created for: a later reuse (never expected) drops stale notes.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const open = playNonce !== undefined;
  useRevealOnFocus(panelRef, open);

  // Right after a link goes to the library, its confirmation is the only video
  // choice on screen (the field hides). Collapsing the row dismisses it.
  const confirming = videoNote?.kind === "library";
  const [panelOpen, setPanelOpen] = useState(open);
  if (panelOpen !== open) {
    setPanelOpen(open);
    if (!open && confirming) setVideoNote(null);
  }
  const noteActionRef = useRef<HTMLButtonElement>(null);
  /** The field had focus when its link went to the library: focus moves to the confirmation. */
  const focusNoteRef = useRef(false);
  const editLibraryRef = useRef<HTMLButtonElement>(null);

  // The entry was just saved from the library dialog: an open choice or an
  // Undo here would act on values that are no longer the library's (Undo
  // would overwrite the dialog's save), so they go.
  const [seenLibraryEdit, setSeenLibraryEdit] = useState(libraryEditNonce);
  if (seenLibraryEdit !== libraryEditNonce) {
    setSeenLibraryEdit(libraryEditNonce);
    setSwap(null);
    setVideoNote(null);
    setVideoDraft("");
    setVideoError(null);
    setTextNote(null);
    setTextError(null);
  }

  const name = exercise.name.trim();
  const displayName = name || t("ed.row.untitled");
  const excerpt = richTextExcerpt(exercise.instructions, 160);
  const dose = doseParts(exercise.sets, exercise.reps, lang);
  const doseFull = displayDose(doseText(dose));

  const libraryUrl = linked?.youtube_url ?? null;
  const videoId = effectiveVideoId(exercise.media_url, libraryUrl);
  const source = videoSource(exercise.media_url, libraryUrl);
  const libraryHasVideo = Boolean(parseYouTubeId(libraryUrl));
  const override = exercise.media_url ?? "";
  // A non-YouTube http(s) override that the client gets as a "Watch demo"
  // link (same rule as the client view), so the editor says so.
  const externalUrl = externalVideoUrl(exercise.media_url, libraryUrl);
  const overrideInvalid = override.trim() !== "" && !parseYouTubeId(override) && !externalUrl;
  const overrideHint = overrideInvalid || externalUrl !== null;
  const forClient = scope === "client";
  const scopeKey = scopeKeyOf(scope);
  const videoCopy = videoFieldCopy({ libraryHasVideo, scope, busy: videoBusy, hasNote: videoNote !== null });
  const atTop = index === 0;
  const atBottom = index === count - 1;

  // The prescription as the presets read it (the text itself is never rewritten).
  const parsed = parseDose(exercise.reps);
  const pressed = pressedPreset(exercise.reps);
  // An unlinked row whose name is already in the library: offer to link it instead of adding a duplicate.
  const nameMatch =
    !exercise.library_id && name ? library.find((item) => foldSearch(item.name) === foldSearch(name)) : undefined;
  const textState = linked ? textSyncState(exercise, linked) : "same";

  // Cmd/Ctrl+Enter on the previous row opened this one: put the caret where typing continues.
  useEffect(() => {
    if (!open || !autoFocusField) return;
    const target = autoFocusField === "reps" ? repsRef.current : document.getElementById(nameId);
    target?.focus();
    onAutoFocused?.();
  }, [open, autoFocusField, nameId, onAutoFocused]);

  // The field hides behind the confirmation: keep keyboard focus in the row.
  useEffect(() => {
    if (videoNote?.kind !== "library" || !focusNoteRef.current) return;
    focusNoteRef.current = false;
    noteActionRef.current?.focus();
  }, [videoNote]);

  // A new inline choice or note: keep it on screen while its field has focus (iPad keyboard).
  useEffect(() => {
    const group = videoGroupRef.current;
    if (group && group.contains(document.activeElement)) revealInViewport(group, document.activeElement);
  }, [videoNote, videoError, videoBusy]);
  useEffect(() => {
    const group = textGroupRef.current;
    if (group && group.contains(document.activeElement)) revealInViewport(revealGroupOf(group), document.activeElement);
  }, [textNote, textState, textBusy]);

  function pick(item: LibraryExercise) {
    // Untouched cues and the old exercise's own video follow the new exercise;
    // edited cues and a video of his own stay until Alişan chooses (swap.ts).
    const { patch, choice } = swapExercise(exercise, linked, item);
    onPatch({ name: item.name, library_id: item.id, saveToLibrary: false, ...patch });
    setSwap(choice);
    setVideoNote(null);
    setTextNote(null);
  }

  /** Settle one part of the swap choice; the box closes when nothing is left. */
  function settle(part: "text" | "video", patch?: Partial<ExerciseDraft>) {
    if (patch) onPatch(patch);
    setSwap((current) => {
      if (!current) return null;
      const next = { ...current, text: part === "text" ? null : current.text, video: part === "video" ? false : current.video };
      return next.text === null && !next.video ? null : next;
    });
  }

  // ---- prescription ----
  const presetsOf = (kind: "reps" | "time") => DOSE_PRESETS.filter((p) => p.kind === kind);
  const applyPreset = (preset: (typeof DOSE_PRESETS)[number]) =>
    onPatch({ reps: writeDose(preset, { side: parsed.side, lang: contentLang }) });

  // ---- video (linked rows) ----
  async function loadUsage(entry: LibraryExercise, url: string) {
    const usage = await libraryOps.usage(entry);
    if (!mountedRef.current || !usage) return;
    setVideoNote((note) => (note && note.url === url && note.kind !== "here" ? { ...note, usage } : note));
  }

  async function toLibrary(url: string, replaced: boolean, previousOverride: string | null) {
    if (!linked) return;
    // Before the field is disabled (a disabled field loses focus).
    const active = document.activeElement;
    focusNoteRef.current = active instanceof HTMLElement && Boolean(videoGroupRef.current?.contains(active));
    setVideoBusy(true);
    setVideoError(null);
    const res = await libraryOps.setVideo(linked, url);
    if (!mountedRef.current) return;
    setVideoBusy(false);
    if (!res.ok) {
      setVideoError(res.error);
      return;
    }
    // The library now plays it here too; the row keeps no copy of its own.
    if (exercise.media_url) onPatch({ media_url: null });
    setVideoDraft("");
    setVideoNote({ kind: "library", url, replaced, previousLibrary: res.previous, previousOverride, usage: null });
    void loadUsage(linked, url);
  }

  function commitVideo(raw: string) {
    const text = raw.trim();
    if (!text || !linked || videoBusy) return;
    const id = parseYouTubeId(text);
    if (!id) {
      setVideoError(t("ed.video.invalidLink"));
      return;
    }
    setVideoError(null);
    const url = normalizeYouTubeUrl(text) ?? text;
    if (!libraryHasVideo) {
      void toLibrary(url, false, exercise.media_url);
      return;
    }
    if (id === parseYouTubeId(libraryUrl)) {
      // The library's own video: nothing to choose, the row just uses it.
      if (exercise.media_url) onPatch({ media_url: null });
      setVideoDraft("");
      setVideoNote(null);
      return;
    }
    // Nothing is saved until "Replace in library" or "Only this …" is chosen.
    setVideoNote({ kind: "pending", url, usage: null });
    void loadUsage(linked, url);
  }

  async function moveHere(note: Extract<VideoNote, { kind: "library" }>) {
    if (!linked) return;
    setVideoBusy(true);
    const ok = await libraryOps.restoreVideo(linked, note.previousLibrary);
    if (!mountedRef.current) return;
    setVideoBusy(false);
    if (!ok) {
      setVideoError(t("ed.video.libraryError"));
      return;
    }
    onPatch({ media_url: note.url });
    setVideoNote({
      kind: "here",
      url: note.url,
      fromLibrary: true,
      previousLibrary: note.previousLibrary,
      previousOverride: note.previousOverride,
    });
  }

  async function undoVideo(note: Exclude<VideoNote, { kind: "pending" }>) {
    if (note.kind === "library" && linked) {
      setVideoBusy(true);
      const ok = await libraryOps.restoreVideo(linked, note.previousLibrary);
      if (!mountedRef.current) return;
      setVideoBusy(false);
      if (!ok) {
        setVideoError(t("ed.video.libraryError"));
        return;
      }
    }
    onPatch({ media_url: note.previousOverride });
    setVideoNote(null);
    setVideoError(null);
  }

  function onVideoPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").trim();
    if (!text) return;
    e.preventDefault();
    setVideoDraft(text);
    commitVideo(text);
  }

  // ---- coaching text ----
  async function saveText() {
    if (!linked || textBusy) return;
    setTextBusy(true);
    setTextError(null);
    const res = await libraryOps.saveText(linked, exercise.instructions ?? "");
    if (!mountedRef.current) return;
    setTextBusy(false);
    if (!res.ok) {
      setTextError(res.error);
      return;
    }
    const { ok: _ok, ...result } = res;
    void _ok;
    setTextNote({ kind: "saved", result });
  }

  async function undoText(note: TextNote) {
    if (note.kind === "replaced") {
      onPatch({ instructions: note.previous });
      setTextNote(null);
      return;
    }
    if (!linked) return;
    setTextBusy(true);
    const ok = await libraryOps.undoText(linked, note.result);
    if (!mountedRef.current) return;
    setTextBusy(false);
    if (ok) setTextNote(null);
  }

  // ---- keyboard ----
  function collapse() {
    onToggle();
    toggleRef.current?.focus();
  }

  /**
   * The library dialog closed: focus goes back to "Edit in library", or, when
   * the save took that button away (the library video was removed), to the
   * video field, else the row's own toggle.
   */
  function focusAfterLibraryEdit() {
    const button = editLibraryRef.current;
    const field = document.getElementById(overrideId);
    const target =
      button?.isConnected && !button.disabled
        ? button
        : field instanceof HTMLInputElement && !field.disabled
          ? field
          : toggleRef.current;
    target?.focus();
  }

  function onPanelKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    collapse();
  }

  function onPanelKeyDownCapture(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    e.stopPropagation();
    onNext();
  }

  const textLine = (() => {
    if (!linked) return null;
    if (textBusy) return { message: t("ed.text.saving"), actions: null as ReactNode };
    if (textNote?.kind === "saved") {
      const r = textNote.result;
      return {
        message: r.total === 0 ? t("ed.text.savedNone") : t("ed.text.saved", { updated: r.updated, total: r.total, kept: r.kept }),
        actions: (
          <button type="button" onClick={() => void undoText(textNote)} className={choiceButton}>
            {t("ed.undo")}
          </button>
        ),
      };
    }
    if (textNote?.kind === "replaced") {
      return {
        message: t("ed.text.replaced"),
        actions: (
          <button type="button" onClick={() => void undoText(textNote)} className={choiceButton}>
            {t("ed.undo")}
          </button>
        ),
      };
    }
    if (textState === "edited") {
      return {
        message: t("ed.text.differsEdited"),
        actions: (
          <button type="button" onClick={() => void saveText()} className={choicePrimary}>
            {t("ed.text.save")}
          </button>
        ),
      };
    }
    if (textState === "loaded") {
      return {
        message: t("ed.text.differsLoaded"),
        actions: (
          <>
            <button
              type="button"
              onClick={() => {
                setTextNote({ kind: "replaced", previous: exercise.instructions });
                onPatch({ instructions: linked.default_instructions ?? "" });
              }}
              className={choiceButton}
            >
              {t("ed.text.useLibrary")}
            </button>
            <button type="button" onClick={() => void saveText()} className={choicePrimary}>
              {t("ed.text.saveMine")}
            </button>
          </>
        ),
      };
    }
    return null;
  })();

  const usageText = (usage: LibraryUsage) => ({
    programmes: programmesCount(lang, usage.programmes),
    savedDays: savedDaysCount(lang, usage.savedDays),
  });

  return (
    <li
      ref={itemRef}
      style={style}
      className={`group/row bg-surface first:rounded-t-xl last:rounded-b-xl ${
        dragging
          ? "shadow-lift ring-2 ring-brand/30"
          : sorting
            ? // Only while sorting: the drop itself must not animate rows
              // from their shifted spot into the new order.
              "motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
            : ""
      }`}
    >
      {/* ---- collapsed line ---- */}
      <div className="flex min-h-14 min-w-0 items-center gap-1.5 pl-1 pr-1.5 @md:gap-2.5 @md:pl-1.5 @md:pr-2">
        <button
          type="button"
          {...handleProps}
          aria-label={t("ed.row.reorder", { name: displayName })}
          aria-describedby={reorderHintId}
          // 32px wide in the layout, 44px to touch (the ::before reaches into the gaps).
          className={`relative flex h-11 w-8 flex-none touch-none select-none items-center justify-center rounded-md text-subtle-foreground transition before:absolute before:inset-y-0 before:-inset-x-1.5 before:content-[''] hover:bg-pill hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>

        <span
          aria-hidden
          className="hidden w-5 flex-none text-right text-xs font-semibold tabular-nums text-subtle-foreground @xs:block"
        >
          {index + 1}
        </span>

        {videoId ? (
          <button
            type="button"
            onClick={onPlay}
            aria-label={t("ed.row.playVideo", { name: displayName })}
            // The button is a full 44px tall touch target around the 16:9 thumbnail.
            className="group/thumb flex h-11 w-12 flex-none items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 @md:w-16"
          >
            <span className="relative block aspect-video w-full overflow-hidden rounded-md bg-video-tile">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={youtubeThumb(videoId)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-scrim transition group-hover/thumb:bg-transparent">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-play-badge text-play-badge-fg shadow-soft">
                  <Play className="ml-px h-2.5 w-2.5 fill-current" aria-hidden />
                </span>
              </span>
            </span>
          </button>
        ) : (
          <span
            aria-hidden
            onClick={onToggle}
            className="flex h-11 w-12 flex-none cursor-pointer items-center @md:w-16"
          >
            <span className={`block aspect-video w-full rounded-md ${HATCH}`} />
          </span>
        )}

        <button
          ref={toggleRef}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pl-1 pr-1.5 text-left transition hover:bg-pill/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 @md:gap-3"
        >
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className={`truncate text-sm ${
                  name ? "font-semibold text-foreground" : "font-medium italic text-muted-foreground"
                }`}
              >
                {displayName}
              </span>
              {duplicate && (
                <span title={t("ed.row.duplicateShort")} className="flex-none text-warning">
                  <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
                  <span className="sr-only">{t("ed.row.duplicateShort")}</span>
                </span>
              )}
            </span>
            {excerpt && (
              <span className="block truncate text-xs text-muted-foreground">{excerpt}</span>
            )}
          </span>
          {doseFull && (
            <span
              title={doseFull}
              className="block max-w-[42%] flex-none truncate rounded-full bg-brand-tint px-2.5 py-1 text-xs tabular-nums text-brand"
            >
              {dose.sets && <b className="font-bold">{dose.sets}</b>}
              {displayDose(dose.rest)}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 flex-none text-subtle-foreground motion-safe:transition-transform ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden
          />
        </button>
      </div>

      {/* ---- expanded editor ---- */}
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        onKeyDown={onPanelKeyDown}
        onKeyDownCapture={onPanelKeyDownCapture}
        className="border-t border-border bg-background group-last/row:rounded-b-xl"
      >
        {open && (
          <div className="grid gap-x-6 gap-y-5 p-3 @md:p-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] @4xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            {/* LEFT: exercise + prescription + cues. Named container: labels sit
                beside their fields only when THIS column is wide enough. */}
            <div className="@container/rx min-w-0 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor={nameId} className={sectionLabel}>
                  {t("ed.row.exercise")}
                </label>
                <LibraryCombobox
                  id={nameId}
                  items={library}
                  categories={categories}
                  value={exercise.name}
                  linked={Boolean(exercise.library_id)}
                  onPick={pick}
                  onType={(value) => {
                    setSwap(null);
                    onPatch({ name: value, library_id: null });
                  }}
                />
                {swap && (
                  <div
                    role="group"
                    aria-labelledby={swapId}
                    className="space-y-2 rounded-lg border border-brand/25 bg-brand-tint px-3 py-2.5 text-xs"
                  >
                    <p id={swapId} className="font-semibold text-foreground">
                      {t("ed.swap.title", { name: swap.name })}
                    </p>
                    {swap.text !== null && (
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 text-muted-foreground">{t("ed.swap.textPrompt")}</span>
                        <button type="button" onClick={() => settle("text")} className={choiceButton}>
                          {t("ed.swap.keepText")}
                        </button>
                        <button
                          type="button"
                          onClick={() => settle("text", { instructions: swap.text ?? "" })}
                          className={choicePrimary}
                        >
                          {t("ed.swap.useText", { name: swap.name })}
                        </button>
                      </div>
                    )}
                    {swap.video && (
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 text-muted-foreground">{t("ed.swap.videoPrompt")}</span>
                        <button type="button" onClick={() => settle("video")} className={choiceButton}>
                          {t("ed.swap.keepVideo")}
                        </button>
                        <button
                          type="button"
                          onClick={() => settle("video", { media_url: null })}
                          className={choicePrimary}
                        >
                          {t(libraryHasVideo ? "ed.swap.useLibraryVideo" : "ed.swap.removeVideo")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {duplicate && (
                  <p className="flex items-center gap-1.5 px-0.5 text-xs font-medium text-warning">
                    <TriangleAlert className="h-3.5 w-3.5 flex-none" aria-hidden />
                    {t("ed.row.duplicateShort")}
                  </p>
                )}
                {!exercise.library_id && name !== "" && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {nameMatch ? (
                      <button type="button" onClick={() => pick(nameMatch)} className={choiceButton}>
                        <Link2 className="mr-1.5 h-4 w-4" aria-hidden />
                        {t("ed.row.linkTo", { name: nameMatch.name })}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={onAddToLibrary}
                          disabled={addingToLibrary}
                          aria-describedby={addHintId}
                          className={choiceButton}
                        >
                          <BookPlus className="mr-1.5 h-4 w-4" aria-hidden />
                          {t(addingToLibrary ? "lib.sync.adding" : "lib.sync.add")}
                        </button>
                        <span id={addHintId} className="min-w-0 flex-1 text-xs text-muted-foreground">
                          {t("lib.sync.addHint")}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <fieldset className="min-w-0 space-y-3">
                <legend className={`${sectionLabel} mb-1.5`}>{t("ed.row.prescription")}</legend>
                <div className="grid items-center gap-x-3 gap-y-1 @md/rx:grid-cols-[5.5rem_minmax(0,1fr)]">
                  <span id={setsLabelId} className={fieldLabel}>
                    {t("ed.row.sets")}
                  </span>
                  <SetsPicker
                    value={exercise.sets}
                    onChange={(sets) => onPatch({ sets })}
                    labelledBy={setsLabelId}
                    moreLabel={t("ed.row.setsMore")}
                  />
                </div>
                <div
                  data-row-reveal
                  className="grid items-start gap-x-3 gap-y-1 @md/rx:grid-cols-[5.5rem_minmax(0,1fr)]"
                >
                  <label htmlFor={repsId} className={`${fieldLabel} @md/rx:pt-3`}>
                    {t("ed.row.reps")}
                  </label>
                  <div className="min-w-0 space-y-2">
                    <RepsField
                      id={repsId}
                      fieldRef={(el) => {
                        repsRef.current = el;
                      }}
                      value={exercise.reps ?? ""}
                      onChange={(reps) => onPatch({ reps })}
                      placeholder={t("ed.row.repsPlaceholder")}
                    />
                    {(["reps", "time"] as const).map((kind) => (
                      <div
                        key={kind}
                        role="group"
                        aria-label={t(kind === "reps" ? "ed.row.repPresets" : "ed.row.timePresets")}
                        className="flex flex-wrap gap-1.5"
                      >
                        {presetsOf(kind).map((preset) => (
                          <button
                            key={preset.value}
                            type="button"
                            aria-pressed={pressed === preset}
                            onClick={() => applyPreset(preset)}
                            className={presetButton}
                          >
                            {presetLabel(preset, contentLang)}
                          </button>
                        ))}
                      </div>
                    ))}
                    <button
                      type="button"
                      aria-pressed={parsed.side}
                      onClick={() => onPatch({ reps: toggleSide(exercise.reps, contentLang) })}
                      className="inline-flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-surface pl-2.5 pr-3.5 text-sm font-semibold text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 aria-pressed:border-brand/60 aria-pressed:bg-brand-tint aria-pressed:text-brand"
                    >
                      <span
                        aria-hidden
                        className={`flex h-5 w-5 flex-none items-center justify-center rounded-md border ${
                          parsed.side ? "border-brand bg-brand text-surface" : "border-border bg-surface"
                        }`}
                      >
                        {parsed.side && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      {t("ed.row.eachSide")}
                    </button>
                  </div>
                </div>
              </fieldset>

              <div ref={textGroupRef} data-row-reveal className="space-y-1.5">
                <p id={cuesLabelId} className={sectionLabel}>
                  {t("ed.row.cues")}
                </p>
                <RichTextEditor
                  value={exercise.instructions ?? ""}
                  onChange={(markdown) => {
                    setTextNote(null);
                    setTextError(null);
                    onPatch({ instructions: markdown });
                  }}
                  ariaLabel={t("ed.row.cues")}
                  placeholder={t("ed.row.cuesPlaceholder")}
                  minRows={4}
                />
                {textLine && (
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-1">
                    <p
                      id={textLineId}
                      role={textBusy ? "status" : undefined}
                      aria-live="polite"
                      className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground"
                    >
                      {textLine.message}
                    </p>
                    {textLine.actions && (
                      <span role="group" aria-labelledby={textLineId} className="flex flex-none flex-wrap gap-2">
                        {textLine.actions}
                      </span>
                    )}
                  </div>
                )}
                {textError && (
                  <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-xs text-danger">
                    {textError}
                  </p>
                )}
              </div>
            </div>

            {/* RIGHT: video */}
            <section
              ref={videoGroupRef}
              data-row-reveal
              aria-labelledby={`${uid}-video-heading`}
              className="min-w-0 space-y-2.5"
            >
              <h4 id={`${uid}-video-heading`} className={sectionLabel}>
                {t("ed.video.heading")}
              </h4>
              {videoId ? (
                <YouTubeEmbed
                  key={`${videoId}:${playNonce}`}
                  id={videoId}
                  title={displayName}
                  autoplay={(playNonce ?? 0) > 0}
                  playLabel={t("ed.row.playVideo", { name: displayName })}
                />
              ) : (
                <div
                  className={`flex aspect-video w-full items-center justify-center rounded-xl ${HATCH}`}
                >
                  <span className="mx-3 rounded-full bg-surface px-3 py-1 text-center text-xs font-medium text-muted-foreground shadow-soft">
                    {externalUrl ? t("ed.video.linkOnly") : t("ed.video.none")}
                  </span>
                </div>
              )}

              {(source !== "none" || externalUrl || !linked) && (
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {source === "override" ? (
                    <>
                      <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">
                        {t(forClient ? "ed.video.override" : "ed.video.overrideGeneric")}
                      </span>
                      <button type="button" onClick={() => onPatch({ media_url: null })} className={linkButton}>
                        {libraryHasVideo ? t("ed.video.useLibrary") : t("ed.video.remove")}
                      </button>
                    </>
                  ) : source === "library" && linked ? (
                    <>
                      <span className="min-w-0 text-muted-foreground">{t("ed.video.fromLibrary")}</span>
                      {/* The library's dialog, over the editor: unsaved editor changes stay.
                          Not while this row's own library write is in flight (the
                          dialog would open on, and could save back, the old values). */}
                      {onEditLibrary && (
                        <button
                          ref={editLibraryRef}
                          type="button"
                          aria-haspopup="dialog"
                          disabled={videoBusy || textBusy}
                          onClick={() => onEditLibrary(linked, focusAfterLibraryEdit)}
                          className={`${linkButton} min-w-0 disabled:cursor-wait disabled:opacity-60`}
                        >
                          <span className="truncate">{t("ed.video.editLibrary")}</span>
                        </button>
                      )}
                    </>
                  ) : externalUrl ? (
                    <>
                      <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">
                        {t("ed.video.external")}
                      </span>
                      <button type="button" onClick={() => onPatch({ media_url: null })} className={linkButton}>
                        {t("ed.video.remove")}
                      </button>
                    </>
                  ) : (
                    <span className="text-muted-foreground">{t("ed.video.none")}</span>
                  )}
                </div>
              )}

              {linked ? (
                // Linked: a pasted link is committed on paste or Enter, never per keystroke.
                <div className="space-y-1.5">
                  {!confirming && (
                  <>
                  <label htmlFor={overrideId} className={fieldLabel}>
                    {t(videoCopy.label)}
                  </label>
                  <input
                    id={overrideId}
                    type="text"
                    inputMode="url"
                    enterKeyHint="done"
                    value={videoDraft}
                    onChange={(e) => {
                      setVideoDraft(e.target.value);
                      setVideoError(null);
                    }}
                    onPaste={onVideoPaste}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault();
                        commitVideo(videoDraft);
                      } else if (e.key === "Escape" && (videoNote?.kind === "pending" || videoDraft)) {
                        e.preventDefault();
                        setVideoDraft("");
                        setVideoError(null);
                        if (videoNote?.kind === "pending") setVideoNote(null);
                      }
                    }}
                    disabled={videoBusy}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t("ed.video.overridePlaceholder")}
                    aria-invalid={videoError ? true : undefined}
                    aria-describedby={`${overrideHintId} ${videoLineId}`}
                    className={`h-11 ${inputClass} disabled:opacity-60`}
                  />
                  </>
                  )}
                  {videoError ? (
                    <p
                      id={overrideHintId}
                      role="alert"
                      className="flex items-start gap-1.5 px-0.5 text-xs font-medium text-danger"
                    >
                      <TriangleAlert className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
                      {videoError}
                    </p>
                  ) : (
                    !confirming && (
                    <p id={overrideHintId} className="px-0.5 text-xs leading-relaxed text-muted-foreground">
                      {t(videoCopy.hint)}
                    </p>
                    )
                  )}
                  <div id={videoLineId} aria-live="polite">
                    {videoNote?.kind === "pending" && (
                      <div className="space-y-2 rounded-lg border border-brand/25 bg-brand-tint px-3 py-2.5">
                        <p className="text-xs font-semibold leading-relaxed text-foreground">
                          {t("ed.video.pendingPrompt")}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={videoBusy}
                            onClick={() => void toLibrary(videoNote.url, true, exercise.media_url)}
                            className={choicePrimary}
                          >
                            {videoNote.usage
                              ? t("ed.video.replaceInLibrary", { n: videoNote.usage.programmes + videoNote.usage.savedDays })
                              : t("ed.video.replaceInLibraryPlain")}
                          </button>
                          <button
                            type="button"
                            disabled={videoBusy}
                            onClick={() => {
                              const previousOverride = exercise.media_url;
                              onPatch({ media_url: videoNote.url });
                              setVideoDraft("");
                              setVideoNote({
                                kind: "here",
                                url: videoNote.url,
                                fromLibrary: false,
                                previousLibrary: libraryUrl,
                                previousOverride,
                              });
                            }}
                            className={choiceButton}
                          >
                            {t(`ed.video.only${scopeKey}`)}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVideoNote(null);
                              setVideoDraft("");
                            }}
                            className={`${linkButton} text-sm`}
                          >
                            {t("common.cancel")}
                          </button>
                        </div>
                      </div>
                    )}
                    {videoNote?.kind === "library" && (
                      <div className="space-y-1">
                        <p className="text-xs font-semibold leading-relaxed text-foreground">
                          {videoNote.usage
                            ? t(videoNote.replaced ? "ed.video.replaced" : "ed.video.inLibrary", usageText(videoNote.usage))
                            : t(videoNote.replaced ? "ed.video.replacedCounting" : "ed.video.inLibraryCounting")}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {!videoNote.replaced && (
                            <button
                              ref={noteActionRef}
                              type="button"
                              disabled={videoBusy}
                              onClick={() => void moveHere(videoNote)}
                              className={choiceButton}
                            >
                              {t(`ed.video.only${scopeKey}Instead`)}
                            </button>
                          )}
                          <button
                            ref={videoNote.replaced ? noteActionRef : undefined}
                            type="button"
                            disabled={videoBusy}
                            onClick={() => void undoVideo(videoNote)}
                            className={choiceButton}
                          >
                            {t("ed.undo")}
                          </button>
                        </div>
                      </div>
                    )}
                    {videoNote?.kind === "here" && (
                      <div className="space-y-1">
                        {videoNote.fromLibrary && (
                          <p className="text-xs font-semibold leading-relaxed text-foreground">
                            {t(`ed.video.only${scopeKey}Done`)}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {videoNote.fromLibrary && (
                            <button
                              type="button"
                              disabled={videoBusy}
                              onClick={() => void toLibrary(videoNote.url, false, videoNote.previousOverride)}
                              className={choiceButton}
                            >
                              {t("ed.video.toLibraryInstead")}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={videoBusy}
                            onClick={() => void undoVideo(videoNote)}
                            className={choiceButton}
                          >
                            {t("ed.undo")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // Unlinked (typed) rows keep their own video link, as before.
                <div className="space-y-1">
                  <label htmlFor={overrideId} className={fieldLabel}>
                    {t(forClient ? "ed.video.overrideLabel" : "ed.video.overrideLabelGeneric")}
                  </label>
                  <input
                    id={overrideId}
                    type="text"
                    inputMode="url"
                    value={override}
                    onChange={(e) => onPatch({ media_url: e.target.value.trim() ? e.target.value : null })}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t("ed.video.overridePlaceholder")}
                    aria-invalid={overrideInvalid || undefined}
                    aria-describedby={overrideHint ? overrideHintId : undefined}
                    className={`h-11 ${inputClass}`}
                  />
                  {overrideInvalid && (
                    <p id={overrideHintId} className="flex items-start gap-1.5 px-0.5 text-xs font-medium text-warning">
                      <TriangleAlert className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
                      {t("ed.video.invalid")}
                    </p>
                  )}
                  {externalUrl && (
                    <p id={overrideHintId} className="flex items-start gap-1.5 px-0.5 text-xs text-muted-foreground">
                      <Link2 className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
                      {t("ed.video.externalHint")}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Footer: order + remove */}
            <div className="flex flex-wrap items-center gap-1 border-t border-border pt-3 @2xl:col-span-2">
              <button
                type="button"
                onClick={() => {
                  if (!atTop) onMove(-1);
                }}
                aria-disabled={atTop || undefined}
                className={`${footerBtn} text-muted-foreground hover:bg-pill hover:text-foreground`}
              >
                <ArrowUp className="h-4 w-4" aria-hidden />
                {t("ed.row.moveUp")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!atBottom) onMove(1);
                }}
                aria-disabled={atBottom || undefined}
                className={`${footerBtn} text-muted-foreground hover:bg-pill hover:text-foreground`}
              >
                <ArrowDown className="h-4 w-4" aria-hidden />
                {t("ed.row.moveDown")}
              </button>
              <span className="hidden px-2 text-xs text-subtle-foreground @2xl:inline">{t("ed.row.keysHint")}</span>
              <button
                type="button"
                onClick={onRemove}
                className={`${footerBtn} ml-auto text-danger hover:bg-danger-tint`}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                {t("ed.row.remove")}
              </button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
