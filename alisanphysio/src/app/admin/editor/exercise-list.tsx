"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ExerciseCategory, LibraryExercise } from "@/lib/types";
import type { Lang } from "@/lib/i18n";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import {
  addExerciseToLibrary,
  libraryExerciseUsage,
  removeAddedLibraryExercise,
  restoreLibraryExercise,
  saveLibraryText,
  undoLibraryText,
  updateLibraryFromExercise,
} from "../library-actions";
import { planLibraryEdit, type SavedLibraryEntry } from "@/lib/library-edit";
import ExerciseDialog from "../library/exercise-dialog";
import type { ExerciseDraft } from "./drafts";
import { duplicateFlags, mergeOrder, moveItem, restoreRemoved } from "./dose";
import { useSortable } from "./sortable";
import ExerciseRow, { type LibraryOps, type RowScope } from "./exercise-row";
import AddExerciseSearch from "./add-exercise-search";

/** Row key → play nonce (see ExerciseRow `playNonce`); absent = collapsed. */
type OpenRows = Record<string, number>;
const NONE_OPEN: OpenRows = {};

/**
 * The library as this editor has changed it (an update, an add or an Undo from
 * a row) until router.refresh delivers the server's copy.
 */
interface LibraryOverlay {
  /** The `library` prop this overlay was built on; a new identity resets it. */
  base: LibraryExercise[];
  /** Changed fields per entry id. */
  patched: Record<string, Partial<LibraryExercise>>;
  /** Entries added here, not yet in `base`. */
  added: LibraryExercise[];
  /** Entry ids removed here (an added entry being undone). */
  removed: string[];
}

function freshOverlay(base: LibraryExercise[]): LibraryOverlay {
  return { base, patched: {}, added: [], removed: [] };
}

/** The library with the overlay's changes applied. */
function applyOverlay(o: LibraryOverlay): LibraryExercise[] {
  const removed = new Set(o.removed);
  const withPatch = (item: LibraryExercise) => (o.patched[item.id] ? { ...item, ...o.patched[item.id] } : item);
  const kept = o.base.filter((item) => !removed.has(item.id)).map(withPatch);
  const present = new Set(kept.map((item) => item.id));
  return [
    ...kept,
    ...o.added.filter((item) => !present.has(item.id) && !removed.has(item.id)).map(withPatch),
  ];
}

/**
 * The exercises of the selected day: one-line rows that expand into the full
 * editor, drag-and-drop / keyboard reordering, remove with Undo, and the
 * inline "Add exercise" library search at the bottom. Fully controlled by
 * `exercises` + `onChange`; only which rows are open is local, and that
 * resets whenever `resetKey` (the selected day) changes.
 */
export default function ExerciseList({
  exercises,
  onChange,
  library,
  categories,
  contentLang,
  resetKey,
  scope = "programme",
}: {
  exercises: ExerciseDraft[];
  onChange: (next: ExerciseDraft[]) => void;
  library: LibraryExercise[];
  categories: ExerciseCategory[];
  /** Language of the text the reps chips append (the programme's language). */
  contentLang: Lang;
  /** The selected day's key; open rows reset when it changes. */
  resetKey: string;
  /** Which editor this is ("…for this client" / "this programme" / "this saved day"). */
  scope?: RowScope;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const hintId = `${useId()}-reorder-hint`;

  // The library as this editor has changed it. A fresh `library` identity
  // (router.refresh delivered the server's copy) resets the overlay.
  const [overlay, setOverlay] = useState<LibraryOverlay>(() => freshOverlay(library));
  if (overlay.base !== library) setOverlay(freshOverlay(library));
  const effectiveLibrary = useMemo(() => applyOverlay(overlay), [overlay]);
  const libraryById = useMemo(
    () => new Map(effectiveLibrary.map((item) => [item.id, item])),
    [effectiveLibrary],
  );

  const [addingKey, setAddingKey] = useState<string | null>(null);

  /** "Edit in library" from a row: the entry in the dialog and how its row takes focus back. */
  const [libraryEdit, setLibraryEdit] = useState<{ entry: LibraryExercise; returnFocus: () => void } | null>(null);
  /** Saves from that dialog per entry id (each one drops the linked rows' stale Undo notes). */
  const [libraryEdits, setLibraryEdits] = useState<Record<string, number>>({});

  const duplicates = duplicateFlags(exercises);
  const inDayIds = useMemo(
    () => new Set(exercises.flatMap((e) => (e.library_id ? [e.library_id] : []))),
    [exercises],
  );

  // Open rows belong to one day; switching days starts with all collapsed.
  const [openState, setOpenState] = useState<{ day: string; rows: OpenRows }>({
    day: resetKey,
    rows: NONE_OPEN,
  });
  const openRows = openState.day === resetKey ? openState.rows : NONE_OPEN;
  const setOpen = (fn: (rows: OpenRows) => OpenRows) =>
    setOpenState((s) => ({ day: resetKey, rows: fn(s.day === resetKey ? s.rows : NONE_OPEN) }));

  const toggle = (key: string) =>
    setOpen((rows) => {
      const next = { ...rows };
      if (key in next) delete next[key];
      else next[key] = 0;
      return next;
    });
  /** Thumbnail click: open the row and (re)start its video. */
  const play = (key: string) => setOpen((rows) => ({ ...rows, [key]: (rows[key] ?? 0) + 1 }));
  const expand = (key: string) => setOpen((rows) => (key in rows ? rows : { ...rows, [key]: 0 }));

  // Polite announcements for reorders / adds (screen readers).
  const [announcement, setAnnouncement] = useState("");
  const announce = (message: string) =>
    // A trailing no-break space toggles so repeating the same text re-announces.
    setAnnouncement((prev) => (prev === message ? `${message} ` : message));

  // The latest props, for an Undo clicked after later edits (or another day).
  const latest = useRef({ exercises, onChange, resetKey, mounted: false });
  useEffect(() => {
    latest.current = { exercises, onChange, resetKey, mounted: true };
  });
  useEffect(
    () => () => {
      latest.current.mounted = false;
    },
    [],
  );

  const nameOf = (e: ExerciseDraft) => e.name.trim() || t("ed.row.untitled");

  // The day's row order including removed rows (see mergeOrder), so several
  // removals can be undone in any order and land back in their places.
  const order = useRef<{ day: string; keys: string[] }>({ day: resetKey, keys: [] });
  const rememberOrder = (day: string, keys: string[]) => {
    const memo = order.current.day === day ? order.current.keys : [];
    order.current = { day, keys: mergeOrder(memo, keys) };
    return order.current.keys;
  };

  function move(from: number, to: number) {
    const next = moveItem(exercises, from, to);
    if (next === exercises) return;
    onChange(next);
    announce(
      t("ed.row.moved", { name: nameOf(exercises[from]), pos: to + 1, total: exercises.length }),
    );
  }

  const { listRef, itemRef, itemStyle, handleProps, indicator, active, draggingKey } = useSortable({
    keys: exercises.map((e) => e.key),
    onMove: (from, to) => move(from, to),
  });

  const patch = (key: string, p: Partial<ExerciseDraft>) =>
    onChange(exercises.map((e) => (e.key === key ? { ...e, ...p } : e)));

  function remove(index: number) {
    const row = exercises[index];
    if (!row) return;
    const day = resetKey;
    // Remember where it was so Undo puts it back between the same rows, even
    // after other removals (or their Undos) in between.
    rememberOrder(day, exercises.map((e) => e.key));
    const at = {
      index,
      prevKey: exercises[index - 1]?.key ?? null,
      nextKey: exercises[index + 1]?.key ?? null,
    };
    onChange(exercises.filter((e) => e.key !== row.key));
    toast(t("ed.row.removed", { name: nameOf(row) }), {
      action: {
        label: t("ed.row.undo"),
        onClick: () => {
          const cur = latest.current;
          // Only restore into the same day the row came from.
          if (!cur.mounted || cur.resetKey !== day) {
            toast.error(t("ed.row.undoUnavailable"));
            return;
          }
          const memo = rememberOrder(day, cur.exercises.map((e) => e.key));
          const next = restoreRemoved(cur.exercises, row, at, memo);
          if (next !== cur.exercises) cur.onChange(next);
        },
      },
    });
  }

  function add(draft: ExerciseDraft, { custom }: { custom: boolean }) {
    onChange([...exercises, draft]);
    if (custom) expand(draft.key);
    announce(t("ed.add.added", { name: nameOf(draft) }));
  }

  /** Patch a row through the latest props, if it is still in the list. */
  function patchRow(key: string, p: Partial<ExerciseDraft>) {
    const cur = latest.current;
    if (!cur.mounted || !cur.exercises.some((e) => e.key === key)) return;
    cur.onChange(cur.exercises.map((e) => (e.key === key ? { ...e, ...p } : e)));
  }

  function patchEntry(id: string, values: Partial<LibraryExercise>) {
    setOverlay((o) => ({ ...o, patched: { ...o.patched, [id]: { ...o.patched[id], ...values } } }));
  }

  /**
   * The library writes a row makes right away (a pasted video, "Save to
   * library" for its cues, and their Undos). Each one patches the overlay so
   * every row of this editor shows the change before router.refresh lands.
   */
  const libraryOps = useMemo<LibraryOps>(
    () => ({
      async setVideo(entry, url) {
        try {
          const res = await updateLibraryFromExercise({ id: entry.id, videoUrl: url });
          if (!res.ok) return { ok: false, error: res.error };
          patchEntry(entry.id, res.next);
          router.refresh();
          return { ok: true, previous: res.previous.youtube_url ?? null };
        } catch {
          return { ok: false, error: t("ed.video.libraryError") };
        }
      },
      async restoreVideo(entry, previous) {
        try {
          const res = await restoreLibraryExercise({ id: entry.id, values: { youtube_url: previous } });
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          patchEntry(entry.id, { youtube_url: previous });
          router.refresh();
          return true;
        } catch {
          toast.error(t("lib.sync.undoError"));
          return false;
        }
      },
      async usage(entry) {
        try {
          const res = await libraryExerciseUsage({ id: entry.id });
          return res.ok ? { programmes: res.programmes, savedDays: res.savedDays } : null;
        } catch {
          return null;
        }
      },
      async saveText(entry, text) {
        try {
          const res = await saveLibraryText({ id: entry.id, text });
          if (!res.ok) return res;
          patchEntry(entry.id, { default_instructions: res.next });
          router.refresh();
          return res;
        } catch {
          return { ok: false, error: t("lib.sync.updateError") };
        }
      },
      async undoText(entry, saved) {
        try {
          const res = await undoLibraryText({ id: entry.id, previous: saved.previous, text: saved.next, rows: saved.rows });
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          patchEntry(entry.id, { default_instructions: saved.previous });
          toast(t("ed.text.undone"));
          router.refresh();
          return true;
        } catch {
          toast.error(t("lib.sync.undoError"));
          return false;
        }
      },
    }),
    // patchEntry only calls setOverlay; router / toast / t are stable for this editor.
    [router, toast, t],
  );

  // Cmd/Ctrl+Enter: the row to open next and the field to put the caret in.
  const [autoFocus, setAutoFocus] = useState<{ key: string; field: "name" | "reps" } | null>(null);
  const clearAutoFocus = useCallback(() => setAutoFocus(null), []);
  const addSearchRef = useRef<HTMLDivElement>(null);

  function openNext(index: number) {
    const current = exercises[index];
    const next = exercises[index + 1];
    setOpen((rows) => {
      const out = { ...rows };
      if (current) delete out[current.key];
      if (next && !(next.key in out)) out[next.key] = 0;
      return out;
    });
    if (next) {
      setAutoFocus({ key: next.key, field: next.name.trim() ? "reps" : "name" });
    } else {
      // The last exercise: carry on in "Add exercise".
      requestAnimationFrame(() => addSearchRef.current?.querySelector<HTMLInputElement>("input")?.focus());
    }
  }

  /** "Add to library" from an unlinked row: a new entry, which the row then links to. */
  async function addToLibrary(row: ExerciseDraft) {
    setAddingKey(row.key);
    try {
      const res = await addExerciseToLibrary({
        name: row.name,
        instructions: row.instructions,
        videoUrl: row.media_url,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const { entry } = res;
      setOverlay((o) => ({
        ...o,
        added: [...o.added.filter((item) => item.id !== entry.id), entry],
        removed: o.removed.filter((id) => id !== entry.id),
      }));
      patchRow(row.key, { library_id: entry.id, saveToLibrary: false });
      toast(t("lib.sync.addedToast", { name: entry.name }), {
        action: { label: t("ed.undo"), onClick: () => void undoAddToLibrary(row.key, entry) },
      });
      router.refresh();
    } catch {
      toast.error(t("lib.sync.addError"));
    } finally {
      setAddingKey(null);
    }
  }

  /**
   * The library dialog saved `before` as `saved`: every row shows the saved
   * values at once (overlay), rows of this day linked to it that still carry
   * its old name take the new one and stay linked, then the server's copy.
   */
  function libraryEntrySaved(before: LibraryExercise, saved: SavedLibraryEntry) {
    const cur = latest.current;
    const plan = planLibraryEdit(cur.exercises, before, saved);
    patchEntry(saved.id, plan.patch);
    if (cur.mounted && plan.rows !== cur.exercises) cur.onChange(plan.rows);
    setLibraryEdits((edits) => ({ ...edits, [saved.id]: (edits[saved.id] ?? 0) + 1 }));
    // Closed by now if Cancel was pressed while saving; never close another entry's dialog.
    setLibraryEdit((open) => (open?.entry.id === saved.id ? null : open));
    toast(t("ed.video.editLibraryUpdated"));
    router.refresh();
  }

  /** Undo of an add: the entry goes, and the row unlinks if it is still linked to it. */
  async function undoAddToLibrary(rowKey: string, entry: LibraryExercise) {
    try {
      const res = await removeAddedLibraryExercise({ id: entry.id });
      if (!res.ok) {
        toast.error(t("lib.sync.undoError"));
        return;
      }
      setOverlay((o) => ({
        ...o,
        added: o.added.filter((item) => item.id !== entry.id),
        removed: [...o.removed.filter((id) => id !== entry.id), entry.id],
      }));
      const cur = latest.current;
      if (cur.mounted && cur.exercises.some((e) => e.key === rowKey && e.library_id === entry.id)) {
        cur.onChange(cur.exercises.map((e) => (e.key === rowKey ? { ...e, library_id: null } : e)));
      }
      toast(t("lib.sync.addUndone", { name: entry.name }));
      router.refresh();
    } catch {
      toast.error(t("lib.sync.undoError"));
    }
  }

  return (
    <>
      <div className="@container min-w-0">
        <p id={hintId} className="sr-only">
          {t("ed.row.reorderHint")}
        </p>

        {exercises.length > 0 ? (
          <div className="relative">
            <ol
              ref={listRef}
              aria-label={t("ed.row.listLabel")}
              className="divide-y divide-border rounded-xl border border-border bg-surface"
            >
              {exercises.map((exercise, index) => (
                <ExerciseRow
                  key={exercise.key}
                  exercise={exercise}
                  index={index}
                  count={exercises.length}
                  playNonce={openRows[exercise.key]}
                  duplicate={duplicates[index]}
                  linked={exercise.library_id ? libraryById.get(exercise.library_id) : undefined}
                  library={effectiveLibrary}
                  categories={categories}
                  contentLang={contentLang}
                  scope={scope}
                  reorderHintId={hintId}
                  dragging={draggingKey === exercise.key}
                  sorting={active}
                  itemRef={itemRef(exercise.key)}
                  style={itemStyle(index)}
                  handleProps={handleProps(exercise.key, index)}
                  onPatch={(p) => patch(exercise.key, p)}
                  onToggle={() => toggle(exercise.key)}
                  onPlay={() => play(exercise.key)}
                  onMove={(direction) => move(index, index + direction)}
                  onRemove={() => remove(index)}
                  onNext={() => openNext(index)}
                  libraryOps={libraryOps}
                  autoFocusField={autoFocus?.key === exercise.key ? autoFocus.field : null}
                  onAutoFocused={clearAutoFocus}
                  onAddToLibrary={() => void addToLibrary(exercise)}
                  addingToLibrary={addingKey === exercise.key}
                  onEditLibrary={(entry, returnFocus) => setLibraryEdit({ entry, returnFocus })}
                  libraryEditNonce={exercise.library_id ? (libraryEdits[exercise.library_id] ?? 0) : 0}
                />
              ))}
            </ol>
            {indicator && (
              <div
                aria-hidden
                style={indicator}
                className="pointer-events-none absolute inset-x-0 z-10 rounded-xl border-2 border-dashed border-brand/50 bg-brand-tint/60"
              />
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border bg-surface px-4 py-6 text-center text-sm text-muted-foreground">
            {t("ed.row.empty")}
          </p>
        )}

        <div ref={addSearchRef}>
          <AddExerciseSearch
            library={effectiveLibrary}
            categories={categories}
            inDayIds={inDayIds}
            contentLang={contentLang}
            onAdd={add}
          />
        </div>

        <p aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>

      {/* Outside the rows: the row panel's Esc (collapse) and Cmd/Ctrl+Enter
          (next exercise) handlers never see the dialog's keys. No Delete here:
          deleting the entry would orphan the rows linked to it. */}
      {libraryEdit && (
        <ExerciseDialog
          key={libraryEdit.entry.id}
          editing={libraryEdit.entry}
          categories={categories}
          onClose={() => setLibraryEdit(null)}
          onSaved={(saved) => {
            if (saved) libraryEntrySaved(libraryEdit.entry, saved);
          }}
          returnFocus={libraryEdit.returnFocus}
        />
      )}
    </>
  );
}
