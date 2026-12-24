"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { exercisesCount } from "@/lib/i18n";
import { savedDayNameKey } from "@/lib/saved-days";
import { addBlankPick, movePick, pickNumber, pickPlaces, removePick, togglePick, type DayPick } from "@/lib/saved-day-picks";
import type { TemplateWithExercises } from "@/lib/types";

/** Exercises shown in a preview before "+ N more". */
const PREVIEW_MAX = 24;

const iconButton =
  "flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-border bg-surface text-foreground transition hover:bg-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 aria-disabled:cursor-not-allowed aria-disabled:text-subtle-foreground aria-disabled:hover:bg-surface";

/**
 * Multi-select of saved days with the picked days in order beside it. Picking
 * order is day order; "Preview" opens a day's full exercise list with where it
 * was saved from; the right panel reorders (up / down / remove) and, when
 * `allowBlank`, adds blank days. Controlled by `picks` / `onChange`; the
 * parent renders the primary action into the panel (`action`).
 * Keyboard: the search is focused first; Enter picks the first visible day
 * that isn't picked yet, Cmd/Ctrl+Enter runs `onSubmit`.
 */
export default function SavedDayPicker({
  savedDays,
  picks,
  onChange,
  allowBlank = false,
  autoFocusSearch = true,
  action,
  note,
  onSubmit,
  firstDayNumber = 1,
  hasDaily = false,
  single = false,
}: {
  savedDays: TemplateWithExercises[];
  picks: DayPick[];
  onChange: (picks: DayPick[]) => void;
  allowBlank?: boolean;
  autoFocusSearch?: boolean;
  /** The panel's primary button ("Open in editor · 3 days", "Add 2 days"). */
  action: ReactNode;
  /** A line under the picked days ("Each day is a copy…"). */
  note?: string;
  onSubmit?: () => void;
  /** Day number of the first pick (the editor appends after its existing days). */
  firstDayNumber?: number;
  /** The programme has a daily routine already. */
  hasDaily?: boolean;
  /** One day is picked, for the daily routine: no numbers and no order. */
  single?: boolean;
}) {
  const { t, lang } = useI18n();
  const uid = useId();
  const searchId = `${uid}-search`;
  const panelHeadingId = `${uid}-panel`;
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);

  const live = savedDays.filter((d) => !d.deleted_at);
  const byId = new Map(live.map((d) => [d.id, d]));
  const places = pickPlaces(picks, live, { first: firstDayNumber, hasDaily });
  const key = savedDayNameKey(query);
  const visible = key
    ? live.filter((d) =>
        savedDayNameKey(`${d.title} ${d.source_label ?? ""} ${d.exercises.map((e) => e.name).join(" ")}`).includes(key),
      )
    : live;

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) {
      onSubmit?.();
      return;
    }
    const first = visible.find((d) => pickNumber(picks, d.id) === null);
    if (first) {
      onChange(togglePick(picks, first.id));
      e.currentTarget.select();
    }
  }

  const sourceOf = (d: TemplateWithExercises) =>
    d.source_label ? t("sd.fromSource", { source: d.source_label }) : t("sd.createdHere");

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
      {/* Left: search + saved days */}
      <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-4">
        <label htmlFor={searchId} className="sr-only">
          {t("sd.search")}
        </label>
        <div className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40">
          <Search className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
          <input
            id={searchId}
            data-autofocus
            // The page opens with the search focused: the coach types first.
            autoFocus={autoFocusSearch}
            type="search"
            enterKeyHint="done"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder={t("sd.search")}
            autoComplete="off"
            className="min-h-11 w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground sm:text-sm"
          />
        </div>

        {live.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t("sd.insertEmpty")}
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {t("sd.noMatches")}
          </p>
        ) : (
          <ul className="space-y-1.5" aria-label={t("sd.heading")}>
            {visible.map((d) => {
              const n = pickNumber(picks, d.id);
              const open = previewId === d.id;
              const previewList = `${uid}-preview-${d.id}`;
              const exercises = [...d.exercises].sort((a, b) => a.order_index - b.order_index);
              return (
                <li
                  key={d.id}
                  className={`rounded-xl border px-2 py-1 transition ${
                    n !== null ? "border-brand/60 bg-brand-tint" : "border-border bg-surface"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={n !== null}
                      onClick={() => onChange(togglePick(picks, d.id))}
                      className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <span
                        aria-hidden
                        className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg border text-sm font-bold tabular-nums ${
                          n !== null
                            ? "border-transparent bg-brand-solid text-brand-solid-fg"
                            : "border-border bg-surface text-transparent"
                        }`}
                      >
                        {n === null ? "·" : single || places[n - 1] === "daily" ? "✓" : places[n - 1]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                          <span className="font-semibold text-foreground [overflow-wrap:anywhere]">{d.title}</span>
                          <span className="text-xs text-muted-foreground">{exercisesCount(lang, d.exercises.length)}</span>
                          {d.is_daily && <span className="text-xs font-semibold text-brand">{t("ed.daily.label")}</span>}
                        </span>
                        <span className="block text-xs text-subtle-foreground [overflow-wrap:anywhere]">{sourceOf(d)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={previewList}
                      onClick={() => setPreviewId(open ? null : d.id)}
                      className="min-h-11 flex-none rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      {open ? t("np.hide") : t("np.preview")}
                    </button>
                  </div>
                  {open && (
                    <div id={previewList} className="pb-2 pl-12 pr-2">
                      {exercises.length === 0 ? (
                        <p className="text-xs text-muted-foreground">{t("sd.noExercises")}</p>
                      ) : (
                        <ol
                          aria-label={t("np.previewOf", { name: d.title })}
                          className="grid gap-x-5 gap-y-1 text-sm text-foreground sm:grid-cols-2"
                        >
                          {exercises.slice(0, PREVIEW_MAX).map((e, i) => (
                            <li key={e.id} className="min-w-0 truncate">
                              <span className="mr-1.5 tabular-nums text-subtle-foreground">{i + 1}.</span>
                              {e.name}
                            </li>
                          ))}
                          {exercises.length > PREVIEW_MAX && (
                            <li className="text-muted-foreground">{t("np.more", { n: exercises.length - PREVIEW_MAX })}</li>
                          )}
                        </ol>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Right: the picked days, in order */}
      <section
        aria-labelledby={panelHeadingId}
        className="min-w-0 space-y-3.5 rounded-2xl border border-border bg-surface p-4 lg:sticky lg:top-6"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={panelHeadingId} className="font-display text-lg font-bold text-foreground">
            {t(single ? "ed.daily.title" : "np.daysHeading")}
          </h2>
          {!single && <span className="text-xs text-muted-foreground">{t("np.inOrder")}</span>}
        </div>
        {picks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">
            {t(single ? "ed.daily.emptyPick" : "np.emptyPick")}
          </p>
        ) : (
          <ol className="space-y-2" aria-live="polite">
            {picks.map((p, i) => {
              const d = p.id ? byId.get(p.id) : undefined;
              const name = d ? d.title : t("np.blankName");
              const count = d && d.exercises.length > 0 ? exercisesCount(lang, d.exercises.length) : t("np.empty");
              const first = i === 0;
              const last = i === picks.length - 1;
              return (
                <li
                  key={p.key}
                  className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-background py-1.5 pl-3 pr-1.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-brand">
                      {single || places[i] === "daily" ? t("np.dailyLabel", { count }) : t("np.dayLabel", { n: places[i], count })}
                    </span>
                    <span className="block text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{name}</span>
                  </span>
                  {!single && (
                    <>
                      <button
                        type="button"
                        aria-label={t("np.moveUp", { name })}
                        aria-disabled={first || undefined}
                        onClick={() => !first && onChange(movePick(picks, i, -1))}
                        className={iconButton}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={t("np.moveDown", { name })}
                        aria-disabled={last || undefined}
                        onClick={() => !last && onChange(movePick(picks, i, 1))}
                        className={iconButton}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label={t("np.remove", { name })}
                    onClick={() => onChange(removePick(picks, i))}
                    className={iconButton}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {allowBlank && (
          <button
            type="button"
            onClick={() => onChange(addBlankPick(picks))}
            className="min-h-11 w-full rounded-xl border border-dashed border-border px-4 text-sm font-semibold text-muted-foreground transition hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            {t("np.blankDay")}
          </button>
        )}
        {note && <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>}
        {action}
      </section>
    </div>
  );
}
