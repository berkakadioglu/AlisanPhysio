"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, UserPlus } from "lucide-react";
import type {
  ExerciseCategory,
  LibraryExercise,
  TemplateWithExercises,
} from "@/lib/types";
import type { EditorDay, EditorInitial } from "@/lib/program-editor-model";
import { listMonthStarts } from "@/lib/month";
import type { SaveOver, TakenMonth } from "@/lib/month-programs";
import { monthName } from "@/lib/week";
import { exercisesCount, monthLabel, monthTitle, type Lang } from "@/lib/i18n";
import { isWritten } from "@/lib/daily";
import { findSavedDayNameChangeConflict, savedDaySourceLabel } from "@/lib/saved-days";
import { workoutDays } from "@/lib/workout-days";
import { externalVideoUrl } from "@/lib/youtube";
import { useI18n } from "@/app/i18n-provider";
import { useToast } from "@/app/toast";
import type { ExportDoc } from "@/components/program-export-button";
import { saveProgram, deleteProgram, restoreProgram, type ProgramVersion } from "./actions";
import { deleteCatalogProgram } from "./programs/actions";
import { deleteSavedDay, restoreSavedDay, saveTemplate } from "./template-actions";
import SaveDayDialog from "./save-day-dialog";
import InsertSavedDayDialog from "./insert-saved-day-dialog";
import UpdateSavedDayDialog from "./update-saved-day-dialog";
import MonthTakenDialog from "./month-taken-dialog";
import ExerciseList from "./editor/exercise-list";
import { fromDayDraft, toDayDraft, type DayDraft, type ExerciseDraft } from "./editor/drafts";
import {
  appendDay,
  duplicateDay,
  editorSnapshot,
  firstUnnamedExercise,
  hasNamedExercises,
  initialDays,
  moveDay,
  namedExercises,
  patchDay,
  removeDay,
  savedDayIndex,
  setDaily,
  toExportDays,
  toSaveDays,
  toSaveExercises,
} from "./editor/day-ops";
import { formatSavedTime, hasUnsavedEdits, useLeaveGuard, useSaveShortcut } from "./editor/use-dirty";
import EditorHeader, { type SaveStatus } from "./editor/editor-header";
import ShareButton from "./share-dialog";
import { SHARE_UNAVAILABLE, type ShareState } from "@/lib/share-state";
import NotesPanel from "./editor/notes-panel";
import DayRail, { dayTabId } from "./editor/day-rail";
import DayHeader from "./editor/day-header";
import DailySwitch from "./editor/daily-switch";
import { videoSource } from "./editor/dose";
import type { OverflowMenuItem } from "./editor/overflow-menu";

export type { EditorDay, EditorExercise, EditorInitial } from "@/lib/program-editor-model";

export type ProgramEditorProps = {
  mode: "client" | "catalog" | "template";
  /** Client / catalogue programme being edited (absent = new). */
  programId?: string;
  /** Saved day being edited (mode "template"; absent = new). */
  templateId?: string;
  clientId: string | null;
  /** Back link label, PDF "for <name>", save-day source label. */
  clientName?: string | null;
  /** Language of the text the reps chips insert (the client's language). */
  contentLang?: Lang;
  timeZone?: string | null;
  /** Template mode: one day; `initial.title` is the saved day's name. */
  initial: EditorInitial;
  library: LibraryExercise[];
  categories: ExerciseCategory[];
  /** Live saved days (insert dialog + name conflicts). */
  savedDays?: TemplateWithExercises[];
  /** The saved days could not be loaded (the insert dialog says so instead of "none yet"). */
  savedDaysFailed?: boolean;
  /** The programme each of the client's months has already (the newest one of the month). */
  takenMonths?: TakenMonth[];
  /** "New program for December": saved beside the one that month has, without asking again. */
  secondFor?: string | null;
  /**
   * 0-based day to show first (the edit pages pass `?day=N`, so the first
   * save of a new programme lands back on the day the coach was on).
   */
  initialDayIndex?: number;
  /** The programme's private link (client and catalogue programmes; see Share). */
  share?: ShareState;
  /** The database knows the daily routine (0028): without it there is no switch. */
  dailyReady?: boolean;
};

const SAVED_DAYS_HREF = "/admin/programs?tab=saved-days";
const DAY_PANEL_ID = "program-editor-day";
const DAY_TITLE_INPUT = "[data-day-title]";
const NO_MONTHS: TakenMonth[] = [];
/** The save asked something first: nothing was saved, and there is nothing to report. */
const ASKED = "";

/**
 * The ONE editor for client programmes, catalogue programmes and saved days.
 * Header (title, month, save status, PDF, Save, ⋯) → programme notes → a day
 * rail beside the selected day (rows inside are <ExerciseList>). Saving stays
 * on the page; a brand-new programme / saved day moves to its edit URL after
 * the first save. Template mode is the same shell with a single day: no rail,
 * no notes, the page title is the saved day's name.
 */
export default function ProgramEditor({
  mode,
  programId,
  templateId,
  clientId,
  clientName = null,
  contentLang,
  timeZone,
  initial,
  library,
  categories,
  savedDays = [],
  savedDaysFailed = false,
  takenMonths = NO_MONTHS,
  secondFor = null,
  initialDayIndex = 0,
  share = SHARE_UNAVAILABLE,
  dailyReady = false,
}: ProgramEditorProps) {
  const router = useRouter();
  const toast = useToast();
  const { t, lang } = useI18n();
  const isTemplate = mode === "template";

  // The saved row's id. Starts from the props and is set by the first save of
  // a new programme / saved day, so a second save never creates a duplicate.
  const [currentId, setCurrentId] = useState(isTemplate ? templateId : programId);
  const [title, setTitle] = useState(initial.title);
  const [monthStartDate, setMonthStartDate] = useState(initial.monthStartDate);
  const [notes, setNotes] = useState(initial.notes);
  const [days, setDays] = useState<DayDraft[]>(() => initialDays(initial.days));
  // null = the first day (a removed key also falls back to the first day).
  const [selectedKey, setSelectedKey] = useState<string | null>(
    () => days[initialDayIndex]?.key ?? null,
  );
  const [saving, setSaving] = useState(false);
  // The first save of a NEW programme / saved day navigates to its edit URL,
  // which mounts a fresh editor. From the click until then the editor is
  // locked (inert), so nothing can be typed into the instance that is about to
  // be replaced. (Saves of an existing record never lock: the editor stays.)
  const [firstSaveLock, setFirstSaveLock] = useState(false);
  // The same, for toast Undo closures (rendered outside the inert regions and
  // holding stale state): they must not change the instance being replaced —
  // that edit would never be saved, and it would re-arm the leave guard.
  const lockedRef = useRef(false);
  const lock = (on: boolean) => {
    lockedRef.current = on;
    setFirstSaveLock(on);
  };
  const saveInProgressError = () => toast.error(t("ed.error.stillSaving"));
  // A transition, so the old editor stays rendered (and locked) until the
  // edit page is ready.
  const [, startNav] = useTransition();
  // The refresh after a save: no PDF starts while it runs (see afterSave).
  const [refreshing, startRefresh] = useTransition();
  // Undo closures (toasts) can outlive this editor instance.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    editorSnapshot({ ...initial, days: initialDays(initial.days) }),
  );
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveDayKey, setSaveDayKey] = useState<string | null>(null);
  const [updateDayKey, setUpdateDayKey] = useState<string | null>(null);
  // true: new days. A day's key: a saved routine takes the place of its text.
  const [insertOpen, setInsertOpen] = useState<boolean | string>(false);
  // The month as it was last saved: there a save is an edit in place.
  const [savedMonth, setSavedMonth] = useState(initial.monthStartDate);
  const [second, setSecond] = useState(secondFor);
  // What the server said about a month since the page was loaded.
  const [heard, setHeard] = useState<{ month: string; program: TakenMonth | null; since: TakenMonth[] } | null>(null);
  // The question of a save into a month that has a programme already.
  const [asking, setAsking] = useState<TakenMonth | null>(null);
  // Before React has drawn the disabled button: a second tap is the same save.
  const savingNow = useRef(false);

  /** Another programme that stands in the chosen month; null = the month is free, or this one's own. */
  const taken =
    mode !== "client" || (currentId && monthStartDate === savedMonth)
      ? null
      : heard && heard.month === monthStartDate && heard.since === takenMonths
        ? heard.program
        : (takenMonths.find((m) => m.month === monthStartDate && m.id !== currentId) ?? null);
  /** He said so before he came: "New program for December". */
  const asSecond = taken !== null && second === monthStartDate;

  const selectedIndex = Math.max(0, days.findIndex((d) => d.key === selectedKey));
  const selectedDay = days[selectedIndex];

  // "Update saved day": the live saved day a day came from (deleted ones and
  // ones that no longer exist are not offered). The day whose update dialog is
  // open keeps its key while the dialog is open.
  const savedDayById = (id: string | null) =>
    id ? savedDays.find((d) => d.id === id && !d.deleted_at) : undefined;
  const updateTarget = savedDayById(selectedDay.sourceTemplateId);
  const updateDay = updateDayKey ? days.find((d) => d.key === updateDayKey) : undefined;
  const updateDayTarget = savedDayById(updateDay?.sourceTemplateId ?? null);
  const updateDayCopy = useMemo(() => (updateDay ? fromDayDraft(updateDay) : null), [updateDay]);
  const updateOpen = Boolean(updateDayCopy && updateDayTarget);

  const snapshot = useMemo(
    () => editorSnapshot({ title, monthStartDate, notes, days }),
    [title, monthStartDate, notes, days],
  );
  const dirty = snapshot !== savedSnapshot;
  // The latest state for the save dialog's callbacks (they can run after the
  // render that created them, e.g. an Undo toast).
  const latest = useRef({ days, title, monthStartDate, notes, snapshot, savedSnapshot });
  useEffect(() => {
    latest.current = { days, title, monthStartDate, notes, snapshot, savedSnapshot };
  });
  // afterCommit(): resolves once every state update made so far has rendered
  // and its effects ran (`latest` above, and the leave guard's: with nothing
  // unsaved it no longer listens for unloads).
  const [, setCommitTick] = useState(0);
  const commitWaiters = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (commitWaiters.current.length === 0) return;
    for (const resolve of commitWaiters.current.splice(0)) resolve();
  });
  const afterCommit = () =>
    new Promise<void>((resolve) => {
      commitWaiters.current.push(resolve);
      setCommitTick((n) => n + 1);
    });
  // Covers tab close / reload, every same-origin link (header nav, back link…)
  // and the browser Back button. `releaseGuard()` before navigating ourselves.
  // Suspended during the first save: nothing may push a guard entry at the
  // "new" URL that the edit URL then lands on top of.
  const releaseGuard = useLeaveGuard(dirty, t("ed.leaveConfirm"), firstSaveLock);
  // Not while a dialog is open (Ctrl+S there must not save the whole editor).
  useSaveShortcut(() => {
    if (!saveDayKey && !insertOpen && !updateOpen && !asking) void onSave();
  });

  /** Guard for programmatic navigation (router.push) away from unsaved changes. */
  const confirmLeave = () => !dirty || confirm(t("ed.leaveConfirm"));

  const backHref =
    mode === "client" && clientId
      ? `/admin/clients/${clientId}`
      : mode === "catalog"
        ? "/admin/programs"
        : SAVED_DAYS_HREF;
  const backLabel =
    mode === "client"
      ? clientName?.trim() || t("editor.backToClient")
      : mode === "catalog"
        ? t("ed.back.catalogue")
        : t("ed.back.savedDays");

  // Month options include the original date and a few months either side
  // (in case we're editing an older program outside that window).
  const monthOptions = useMemo(() => {
    const set = new Set(listMonthStarts(3, 8, new Date(), timeZone));
    if (monthStartDate) set.add(monthStartDate);
    return [...set].sort();
  }, [monthStartDate, timeZone]);
  const usedSet = useMemo(() => new Set(takenMonths.map((m) => m.month)), [takenMonths]);

  function selectMonth(month: string) {
    setMonthStartDate(month);
    setTitle(monthTitle(month, lang));
  }

  // ---- day mutations ----
  const setDayExercises = (key: string, exercises: ExerciseDraft[]) => {
    // While locked the list is inert, so this can only be a row's toast Undo.
    if (lockedRef.current) return saveInProgressError();
    setDays((ds) => patchDay(ds, key, { exercises }));
  };

  function addDay() {
    const next = appendDay(days);
    setDays(next.days);
    setSelectedKey(next.key);
    // Name the new day straight away (after React has rendered it).
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(DAY_TITLE_INPUT)?.focus(),
    );
  }

  function onDuplicateDay() {
    const next = duplicateDay(days, selectedDay.key);
    setDays(next.days);
    if (next.key) setSelectedKey(next.key);
  }

  function onDeleteDay() {
    if (hasNamedExercises(selectedDay) && !confirm(t("editor.confirmDeleteDay"))) return;
    const next = removeDay(days, selectedDay.key);
    setDays(next.days);
    setSelectedKey(next.selectedKey);
  }

  /** Saved days always land as NEW last days, in pick order; Undo removes exactly them. */
  function onInsertSavedDays(inserted: { day: EditorDay; savedDay: TemplateWithExercises }[]) {
    if (inserted.length === 0) return;
    const previousKey = selectedDay.key;
    const drafts = inserted.map(({ day }) => toDayDraft(day));
    const from = workoutDays(days).length + 1;
    const next = drafts.reduce((acc, draft) => appendDay(acc, draft).days, days);
    const daily = drafts.some((draft) => next.some((d) => d.key === draft.key && d.daily));
    setDays((ds) => drafts.reduce((acc, draft) => appendDay(acc, draft).days, ds));
    setSelectedKey(drafts[0].key);
    const message =
      drafts.length === 1
        ? t(daily ? "ed.toast.insertedDaily" : "ed.toast.inserted", { name: inserted[0].savedDay.title, n: from })
        : daily
          ? t("ed.toast.insertedDays", { count: drafts.length })
          : t("ed.toast.insertedMany", { count: drafts.length, from, to: from + drafts.length - 1 });
    const keys = new Set(drafts.map((d) => d.key));
    toast(message, {
      action: {
        label: t("ed.undo"),
        onClick: () => {
          // The first save of a new programme remounts the editor: this
          // instance's state is gone, so say so instead of silently no-op'ing.
          if (!mounted.current) {
            toast.error(t("ed.error.undoAfterReload"));
            return;
          }
          if (lockedRef.current) return saveInProgressError();
          setDays((ds) => {
            const kept = ds.filter((d) => !keys.has(d.key));
            return kept.length > 0 ? kept : ds;
          });
          setSelectedKey(previousKey);
        },
      },
    });
  }

  /** "Use a saved routine": its exercises take the place of the text; the day keeps its name. */
  function onUseRoutine(key: string, { day, savedDay }: { day: EditorDay; savedDay: TemplateWithExercises }) {
    const old = days.find((d) => d.key === key);
    if (!old) return;
    const { exercises, sourceTemplateLabel, sourceTemplateId } = toDayDraft(day);
    setDays((ds) => patchDay(ds, key, { exercises, sourceTemplateLabel, sourceTemplateId }));
    toast(t("ed.daily.replaced", { name: savedDay.title }), {
      action: {
        label: t("ed.undo"),
        onClick: () => {
          if (!mounted.current) return toast.error(t("ed.error.undoAfterReload"));
          if (lockedRef.current) return saveInProgressError();
          setDays((ds) =>
            patchDay(ds, key, { exercises: old.exercises, sourceTemplateLabel: old.sourceTemplateLabel, sourceTemplateId: old.sourceTemplateId }),
          );
          setSelectedKey(key);
        },
      },
    });
  }

  function onDaily(key: string, on: boolean) {
    const { days: next, before } = setDaily(days, key, on);
    setDays(next);
    setSelectedKey(key);
    if (before) toast(t("ed.daily.moved", { name: before.title.trim() || t("ed.rail.untitled") }));
  }

  // ---- save / delete ----
  /** Returns true when the editor is moving to the new record's edit URL. */
  async function afterSave(
    id: string,
    sentSnapshot: string,
    editHref: string,
    message: string,
    refresh: boolean,
    undo?: () => void,
  ): Promise<boolean> {
    // A new one, or another one than the one that is open (a month that had a
    // programme): the edits live there now.
    const moves = id !== currentId;
    setCurrentId(id);
    setSavedMonth(monthStartDate);
    setSavedSnapshot(sentSnapshot);
    setSavedAt(formatSavedTime(new Date(), lang));
    toast(message, undo && { action: { label: t("ed.undo"), onClick: undo } });
    // Pop the leave guard's history entry first, so the refresh / replace
    // below applies to the editor's own entry (no stale duplicate behind it).
    await releaseGuard();
    if (moves) {
      // A new programme / saved day moves to its edit URL (a different route
      // segment → a fresh editor with the saved data). Stay on the same day
      // and scroll position; the editor stays locked until it has moved.
      // (Counted among the days the save keeps — blank days are dropped.)
      const href = isTemplate
        ? editHref
        : `${editHref}?day=${savedDayIndex(days, selectedIndex) + 1}`;
      startNav(() => router.replace(href, { scroll: false }));
      return true;
    }
    // Refresh so server data (saved days…) is current. Not when the PDF opens
    // next: WebKit cancels the page's fetches when that navigation starts, and
    // Next answers a cancelled refresh by reloading the page, which cancels the
    // PDF in turn. (Back from the PDF restores or reloads the page anyway.)
    if (refresh) startRefresh(() => router.refresh());
    return false;
  }

  /**
   * Save (the Save button, Ctrl+S, "Save and open PDF"). Resolves null once
   * saved, else the error (shown in the editor's error box), or ASKED: the
   * month has a programme already and nothing was written yet. `over` is the
   * answer to that. `refresh`: false when the PDF opens right after (see
   * afterSave).
   */
  async function onSave({ refresh = true, over }: { refresh?: boolean; over?: SaveOver } = {}): Promise<string | null> {
    if (saving || savingNow.current || firstSaveLock) return t("ed.error.stillSaving");
    // A row without a name would be dropped by the save (with its cues) while
    // the editor kept showing it — block the save and point at the row.
    const unnamed = firstUnnamedExercise(days);
    if (unnamed) {
      setSelectedKey(days[unnamed.dayIndex].key);
      const message = isTemplate || days[unnamed.dayIndex].daily
        ? t("ed.error.unnamedExerciseInDay", { n: unnamed.exerciseIndex + 1 })
        : t("ed.error.unnamedExercise", {
            n: unnamed.exerciseIndex + 1,
            day: unnamed.dayIndex + 1,
          });
      setError(message);
      return message;
    }
    setError(null);
    const answer: SaveOver | undefined = over ?? (asSecond ? { how: "second", programId: taken.id } : undefined);
    if (taken && !answer) {
      askAbout(taken, refresh);
      return ASKED;
    }
    savingNow.current = true;
    setSaving(true);
    if (!currentId || answer) lock(true);
    let moving = false;
    const sentSnapshot = snapshot;
    try {
      if (isTemplate) {
        const res = await saveTemplate({
          id: currentId,
          title,
          daily: Boolean(days[0].daily),
          exercises: toSaveExercises(days[0].exercises),
        });
        if (!res.ok) {
          setError(res.error);
          return res.error;
        }
        moving = await afterSave(
          res.templateId,
          sentSnapshot,
          `/admin/programs/saved-days/${res.templateId}`,
          t("ed.toast.savedDaySaved"),
          refresh,
        );
      } else {
        const res = await saveProgram({
          id: currentId,
          kind: mode,
          clientId: mode === "client" ? clientId : null,
          title,
          monthStartDate: mode === "client" ? monthStartDate : null,
          notes,
          days: toSaveDays(days),
          over: answer,
        });
        if (!res.ok) {
          // The month changed since the page was loaded.
          if (res.month !== undefined) setHeard({ month: monthStartDate, program: res.month, since: takenMonths });
          if (res.month) {
            askAbout(res.month, refresh);
            return ASKED;
          }
          // No second one yet (0026): the next Save offers the other ways.
          if (answer?.how === "second") setSecond(null);
          setError(res.error);
          return res.error;
        }
        const old = res.replaced;
        moving = await afterSave(
          res.programId,
          sentSnapshot,
          mode === "client"
            ? `/admin/clients/${clientId}/programs/${res.programId}/edit`
            : `/admin/programs/${res.programId}/edit`,
          old ? t("ed.over.replaced", { month: monthName(lang, monthStartDate) }) : t("ed.toast.programmeSaved"),
          refresh,
          old && (() => void undoReplace(res.programId, monthStartDate, old)),
        );
      }
    } catch {
      // A network failure / expired session — nothing was saved.
      setError(t("ed.saveFailed"));
      return t("ed.saveFailed");
    } finally {
      savingNow.current = false;
      setSaving(false);
      // Moving to the edit URL: stay locked until this instance is replaced.
      if (!moving) lock(false);
    }
    return null;
  }

  /** The question; from "Save and open PDF" it waits until the share dialog has made room. */
  function askAbout(program: TakenMonth, now: boolean) {
    if (now) setAsking(program);
    else window.setTimeout(() => mounted.current && setAsking(program), 0);
  }

  /** Add or replace, about exactly the programme the dialog named. */
  function answerTaken(how: SaveOver["how"]) {
    if (!asking) return;
    setAsking(null);
    void onSave({ over: { how, programId: asking.id } });
  }

  async function openTaken() {
    if (!asking || !confirmLeave()) return;
    const href = `/admin/clients/${clientId}/programs/${asking.id}/edit`;
    setAsking(null);
    // Agreed: the edits are left behind, so nothing asks a second time.
    setSavedSnapshot(snapshot);
    await releaseGuard();
    router.push(href);
  }

  /** Toast Undo of "Replace the old one". This editor is gone by then: only the router and the toasts are used. */
  async function undoReplace(id: string, month: string, version: ProgramVersion) {
    const again = { action: { label: t("ed.undo"), onClick: () => void undoReplace(id, month, version) } };
    const editor = `/admin/clients/${clientId}/programs/${id}/edit`;
    const isOpen = () => window.location.pathname === editor;
    if (isOpen() && hasUnsavedEdits() && !confirm(t("ed.leaveConfirm"))) {
      toast(t("ed.over.replaced", { month: monthName(lang, month) }), again);
      return;
    }
    const res = await restoreProgram({ programId: id, clientId: clientId!, version }).catch(() => null);
    if (!res?.ok) {
      toast.error(t("ed.over.undoFailed"), again);
      return;
    }
    toast(t("ed.over.undone", { month: monthName(lang, month) }));
    // An open editor still shows what was undone: it starts again with the old version.
    if (isOpen()) {
      const query = new URLSearchParams(window.location.search);
      query.set("back", Date.now().toString(36));
      router.replace(`${editor}?${query}`, { scroll: false });
    } else router.refresh();
  }

  /**
   * "Save and open PDF" (iPad / iPhone, a saved record with unsaved edits): the
   * Save button's save, then wait until the saved state has committed, so the
   * PDF's navigation leaves a clean editor (no leave prompt, nothing to lose).
   * Null when the saved record is what the editor shows; edits made while it
   * saved keep it unsaved (the status line says so) and nothing opens. Into a
   * month that has a programme it asks first, like Save; the PDF is then one
   * tap away on the page of the programme that was written.
   */
  async function saveForPdf(): Promise<string | null> {
    if (!currentId) return t("export.saveFirst");
    const error = await onSave({ refresh: false });
    if (error !== null) return error;
    await afterCommit();
    return latest.current.snapshot === latest.current.savedSnapshot ? null : t("ed.status.dirty");
  }

  async function onDeleteProgram() {
    if (!currentId || isTemplate) return;
    const message =
      mode === "catalog"
        ? t("catalog.confirmDelete", { title })
        : t("editor.confirmDeleteProgram");
    if (!confirm(message)) return;
    setError(null);
    setSaving(true);
    try {
      const res =
        mode === "catalog"
          ? await deleteCatalogProgram(currentId)
          : await deleteProgram({ programId: currentId, clientId });
      if (!res.ok) {
        setError(res.error);
        setSaving(false);
        return;
      }
      setSavedSnapshot(snapshot); // nothing left to warn about
      toast(t("toast.programDeleted"));
      await releaseGuard();
      router.push(backHref);
      router.refresh();
    } catch {
      setError(t("ed.deleteFailed"));
      setSaving(false);
    }
  }

  async function onDeleteSavedDay() {
    if (!currentId || !isTemplate) return;
    const id = currentId;
    const name = title.trim() || t("ed.fallback.savedDay");
    setError(null);
    setSaving(true);
    try {
      const res = await deleteSavedDay({ id });
      if (!res.ok) {
        setError(res.error);
        setSaving(false);
        return;
      }
      setSavedSnapshot(snapshot);
      // Soft delete: it sits in "Recently deleted" — Undo restores it now.
      toast(t("ed.toast.savedDayDeleted", { name }), {
        action: {
          label: t("ed.undo"),
          onClick: async () => {
            const restored = await restoreSavedDay({ id }).catch(() => null);
            if (restored?.ok) {
              toast(t("ed.toast.savedDayRestored", { name }));
              router.refresh();
            } else {
              toast.error(restored && !restored.ok ? restored.error : t("ed.restoreFailed"));
            }
          },
        },
      });
      await releaseGuard();
      router.push(SAVED_DAYS_HREF);
      router.refresh();
    } catch {
      setError(t("ed.deleteFailed"));
      setSaving(false);
    }
  }

  // ---- header ----
  const status: SaveStatus = saving
    ? { kind: "saving" }
    : dirty
      ? { kind: "dirty" }
      : !currentId
        ? { kind: "new" }
        : { kind: "saved", at: savedAt };

  const menuItems: OverflowMenuItem[] = [];
  if (currentId && mode === "catalog") {
    menuItems.push({
      label: t("catalog.assign"),
      Icon: UserPlus,
      disabled: saving || firstSaveLock,
      onSelect: async () => {
        if (!confirmLeave()) return;
        await releaseGuard();
        router.push(`/admin/programs/${currentId}/assign`);
      },
    });
  }
  if (currentId && !isTemplate) {
    menuItems.push({
      label: t("ed.deleteProgramme"),
      Icon: Trash2,
      danger: true,
      disabled: saving || firstSaveLock,
      onSelect: onDeleteProgram,
    });
  }
  if (currentId && isTemplate) {
    menuItems.push({
      label: t("ed.deleteSavedDay"),
      Icon: Trash2,
      danger: true,
      disabled: saving || firstSaveLock,
      onSelect: onDeleteSavedDay,
    });
  }

  // The day handed to the save dialog — a stable copy while the dialog is open.
  const saveDay = saveDayKey ? days.find((d) => d.key === saveDayKey) : undefined;
  const saveDayCopy = useMemo(() => (saveDay ? fromDayDraft(saveDay) : null), [saveDay]);
  // The save dialog's day, captured per render: its callbacks outlive the dialog.
  const saveKey = saveDay?.key ?? null;
  // The programme day the save links to: only when the programme is saved and
  // has no unsaved edits, so its position in the database is the editor's.
  const saveDayPosition = saveDay ? days.indexOf(saveDay) : -1;
  // (Not when the daily routine stood between the others when it was read.)
  const saveLink =
    currentId && !isTemplate && !dirty && saveDay && !days.some((d) => d.moved)
      ? { programId: currentId, dayIndex: savedDayIndex(days, saveDayPosition) }
      : null;

  const nameConflict = isTemplate ? findSavedDayNameChangeConflict(title, savedDays, currentId) : null;

  // Snapshot the live editor state as a self-contained export document (works
  // for unsaved edits + brand-new programmes — the server resolves video ids).
  const getExportDoc = (): ExportDoc =>
    isTemplate
      ? {
          title: title.trim(),
          kind: "template",
          notes: null,
          monthStart: null,
          clientName: null,
          days: [{ title: "", exercises: toExportDays([{ ...days[0], title: "" }])[0]?.exercises ?? [] }],
        }
      : {
          title: title.trim(),
          kind: "program",
          notes: notes.trim() || null,
          monthStart: mode === "client" ? monthStartDate || null : null,
          clientName: mode === "client" ? clientName?.trim() || null : null,
          days: toExportDays(days),
        };

  const header = (
    <EditorHeader
      backHref={backHref}
      exportKind={isTemplate ? "template" : "program"}
      savedId={currentId ?? null}
      dirty={dirty}
      saveForPdf={saveForPdf}
      pdfBlocked={saving || firstSaveLock || refreshing}
      backLabel={backLabel}
      title={title}
      onTitleChange={setTitle}
      titleLabel={
        isTemplate
          ? t("ed.title.savedDay")
          : mode === "catalog"
            ? t("catalog.productName")
            : t("ed.title.programme")
      }
      titlePlaceholder={
        isTemplate
          ? t("ed.title.savedDayPlaceholder")
          : mode === "catalog"
            ? t("catalog.titlePlaceholder")
            : t("editor.titlePlaceholder")
      }
      titleWarning={nameConflict ? t("ed.nameConflict", { name: nameConflict.title }) : null}
      month={
        mode === "client"
          ? {
              value: monthStartDate,
              onChange: selectMonth,
              note: taken && !asSecond ? t("ed.over.taken", { month: monthName(lang, taken.month) }) : null,
              options: monthOptions.map((m) => ({
                value: m,
                label:
                  monthLabel(m, lang) +
                  (usedSet.has(m) && (!programId || m !== initial.monthStartDate)
                    ? ` ${t("editor.hasProgram")}`
                    : ""),
              })),
            }
          : null
      }
      status={status}
      getExportDoc={getExportDoc}
      onSave={() => void onSave()}
      saving={saving || firstSaveLock}
      locked={firstSaveLock}
      menuLabel={t("ed.moreActions")}
      menuItems={menuItems}
      share={
        isTemplate ? null : (
          <ShareButton
            target={{
              programId: currentId ?? null,
              kind: mode === "catalog" ? "catalog" : "client",
              title: title.trim() || initial.title,
              monthStart: mode === "client" ? monthStartDate || null : null,
              clientName: mode === "client" ? clientName : null,
              defaultLang: contentLang ?? lang,
            }}
            initial={share}
            dirty={dirty}
            saveForPdf={saveForPdf}
          />
        )
      }
    />
  );

  const errorBox = error && (
    <p role="alert" className="rounded-lg bg-danger-tint px-3.5 py-2.5 text-sm text-danger">
      {error}
    </p>
  );

  const exerciseList = (day: DayDraft) => (
    <ExerciseList
      exercises={day.exercises}
      onChange={(next) => setDayExercises(day.key, next)}
      library={library}
      categories={categories}
      contentLang={contentLang ?? lang}
      resetKey={day.key}
      scope={mode === "client" ? "client" : mode === "catalog" ? "programme" : "savedDay"}
    />
  );

  const clientFirstName = clientName?.trim().split(/\s+/)[0] || t("ed.daily.client");
  /** The switch of one day; nothing before the database knows the daily routine. */
  const dailySwitch = (day: DayDraft) => {
    if (!dailyReady) return undefined;
    const rows = namedExercises(day.exercises).map((e) => {
      const linked = e.library_id ? library.find((item) => item.id === e.library_id) : undefined;
      const video = videoSource(e.media_url, linked?.youtube_url) !== "none" || externalVideoUrl(e.media_url, linked?.youtube_url) !== null;
      return { sets: e.sets, reps: e.reps, instructions: e.instructions, video };
    });
    const written = Boolean(day.daily) && !isTemplate && isWritten(rows);
    return (
      <DailySwitch
        on={Boolean(day.daily)}
        text={day.daily ? t(isTemplate ? "ed.daily.onSaved" : "ed.daily.on", { name: clientFirstName }) : t("ed.daily.off")}
        written={written ? t("ed.daily.written", { name: clientFirstName }) : null}
        onChange={(on) => onDaily(day.key, on)}
        onUseSaved={savedDays.length > 0 || savedDaysFailed ? () => setInsertOpen(day.key) : undefined}
      />
    );
  };

  if (isTemplate) {
    const day = days[0];
    return (
      <div className="space-y-6" aria-busy={firstSaveLock || undefined}>
        {header}
        {errorBox}
        <section
          aria-labelledby="saved-day-exercises"
          inert={firstSaveLock}
          className="space-y-3"
        >
          <h2
            id="saved-day-exercises"
            className="flex flex-wrap items-baseline gap-x-2 px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("ed.exercisesHeading")}
            <span className="font-medium normal-case tracking-normal text-subtle-foreground">
              {exercisesCount(lang, namedExercises(day.exercises).length)}
            </span>
          </h2>
          {dailySwitch(day)}
          {exerciseList(day)}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6" aria-busy={firstSaveLock || undefined}>
      {header}
      <div inert={firstSaveLock}>
        <NotesPanel
          value={notes}
          onChange={setNotes}
          placeholder={
            mode === "client" ? t("ed.notes.placeholder") : t("ed.notes.catalogPlaceholder")
          }
        />
      </div>
      {errorBox}

      <div inert={firstSaveLock} className="grid gap-5 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:gap-8">
        <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <DayRail
            days={days}
            selectedKey={selectedDay.key}
            panelId={DAY_PANEL_ID}
            onSelect={setSelectedKey}
            onAddDay={addDay}
            onInsertSaved={() => setInsertOpen(true)}
            canInsertSaved={savedDays.length > 0 || savedDaysFailed}
            savedDaysHref={SAVED_DAYS_HREF}
          />
        </aside>

        <section
          id={DAY_PANEL_ID}
          role="tabpanel"
          aria-labelledby={dayTabId(selectedIndex)}
          className="min-w-0 space-y-5"
        >
          {/* No key: it holds no per-day state, and keeping it mounted keeps
              focus on Duplicate / the ⋯ trigger when the selection changes. */}
          <DayHeader
            day={selectedDay}
            dayNumber={selectedIndex + 1}
            dayCount={workoutDays(days).length}
            dailySwitch={dailySwitch(selectedDay)}
            onTitleChange={(value) => setDays((ds) => patchDay(ds, selectedDay.key, { title: value }))}
            onSaveAsTemplate={() => setSaveDayKey(selectedDay.key)}
            updateTargetName={updateTarget?.title ?? null}
            onUpdateSavedDay={updateTarget ? () => setUpdateDayKey(selectedDay.key) : undefined}
            onDuplicate={onDuplicateDay}
            onMove={(dir) => setDays((ds) => moveDay(ds, selectedDay.key, dir))}
            onDelete={onDeleteDay}
          />
          {exerciseList(selectedDay)}
        </section>
      </div>

      {saveDay && saveDayCopy && (
        <SaveDayDialog
          open
          onClose={() => setSaveDayKey(null)}
          day={saveDayCopy}
          dayNumber={saveDayPosition + 1}
          sourceLabel={savedDaySourceLabel({
            clientName: mode === "client" ? clientName : null,
            monthStart: mode === "client" ? monthStartDate : null,
            programTitle: mode === "catalog" ? title : null,
            lang,
          })}
          savedDays={savedDays}
          link={saveLink}
          onSaved={({ templateId, linked }) => {
            if (!saveKey) return;
            const cur = latest.current;
            const next = patchDay(cur.days, saveKey, { sourceTemplateId: templateId });
            setDays(next);
            // Linked: the saved programme now holds the id, so the editor is clean.
            if (linked) {
              setSavedSnapshot(
                editorSnapshot({ title: cur.title, monthStartDate: cur.monthStartDate, notes: cur.notes, days: next }),
              );
            }
          }}
          onUndone={({ templateId, previousTemplateId, linked }) => {
            if (!mounted.current || !saveKey) return;
            const cur = latest.current;
            const wasClean = cur.snapshot === cur.savedSnapshot;
            const next = cur.days.map((d) =>
              d.key === saveKey && d.sourceTemplateId === templateId
                ? { ...d, sourceTemplateId: previousTemplateId }
                : d,
            );
            setDays(next);
            if (linked && wasClean) {
              setSavedSnapshot(
                editorSnapshot({ title: cur.title, monthStartDate: cur.monthStartDate, notes: cur.notes, days: next }),
              );
            }
          }}
        />
      )}
      {updateDayCopy && updateDayTarget && (
        <UpdateSavedDayDialog
          savedDay={updateDayTarget}
          day={updateDayCopy}
          onClose={() => setUpdateDayKey(null)}
        />
      )}
      {asking && (
        <MonthTakenDialog
          taken={asking}
          clientName={clientName}
          timeZone={timeZone}
          from={currentId && savedMonth !== asking.month ? savedMonth : null}
          onAdd={() => answerTaken("second")}
          onReplace={() => answerTaken("replace")}
          onOpen={() => void openTaken()}
          onClose={() => setAsking(null)}
        />
      )}
      {insertOpen && (
        <InsertSavedDayDialog
          open
          onClose={() => setInsertOpen(false)}
          savedDays={savedDays}
          loadFailed={savedDaysFailed}
          nextDayNumber={workoutDays(days).length + 1}
          hasDaily={days.some((d) => d.daily)}
          routine={typeof insertOpen === "string"}
          onInsert={(picked) => (typeof insertOpen === "string" ? picked[0] && onUseRoutine(insertOpen, picked[0]) : onInsertSavedDays(picked))}
        />
      )}
    </div>
  );
}
