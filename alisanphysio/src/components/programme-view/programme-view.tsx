"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { coachingContent } from "@/lib/coaching-blocks";
import { dayParamFor } from "@/lib/share-link";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import RichText from "@/components/rich-text";
import YouTubeEmbed from "@/components/youtube-embed";
import CoachingView from "./coaching-view";

/** Phones: only one exercise open at a time. */
const PHONE_QUERY = "(max-width: 767px)";
/** Notes longer than this start folded to a few lines, with "Read more". */
const NOTES_FOLD_CHARS = 320;

/**
 * THE programme view, used in three places: the private link page
 * (/p/<token>), the client's own programme page and the staff "view as
 * client" preview. Notes in a khaki box, day tabs (sticky), and a readable
 * list where tapping a row opens its video (plays inline) and coaching text.
 * No exercise totals anywhere. The selected day lives in the URL as a NUMBER
 * (?day=2), never as an id: day ids change on every Save.
 */
export default function ProgrammeView({
  lang,
  notes,
  days,
  initialDay = 0,
  syncUrl = true,
  bleed = false,
  beforeDays,
}: {
  lang: Lang;
  notes: string | null;
  days: ViewDay[];
  /** From ?day=N (0-based here). */
  initialDay?: number;
  /** Keep ?day=N in the address bar as days change. */
  syncUrl?: boolean;
  /** The sticky day bar spans the page padding (px-5 / sm:px-8) to the screen edges. */
  bleed?: boolean;
  /** Rendered between the notes and the days (the dashboard's monthly review action). */
  beforeDays?: ReactNode;
}) {
  const [dayIndex, setDayIndex] = useState(() => (initialDay >= 0 && initialDay < days.length ? initialDay : 0));
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [lastOpened, setLastOpened] = useState<string | null>(null);
  const id = useId();
  const panelRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const day = days[dayIndex] ?? days[0];

  /**
   * Bring `el` back into view when its top sits above the screen or UNDER the
   * stuck day tabs (the tab bar never covers the row or heading being read).
   */
  function revealBelowTabs(el: HTMLElement | null | undefined) {
    if (!el) return;
    const nav = navRef.current?.getBoundingClientRect();
    // The bar only covers content while it is stuck at the top of the screen.
    const covered = nav && nav.top <= 1 ? nav.bottom : 0;
    const top = el.getBoundingClientRect().top;
    if (top < covered + 4) window.scrollBy({ top: top - covered - 8 });
  }

  // After a tap opened a row (and on a phone closed the one above it), keep the
  // tapped row where the finger was: fully visible below the sticky tabs.
  useEffect(() => {
    if (lastOpened) revealBelowTabs(rowRefs.current.get(lastOpened));
  }, [lastOpened]);

  function selectDay(index: number) {
    if (index === dayIndex) return;
    setDayIndex(index);
    setOpenKeys([]);
    setLastOpened(null);
    if (syncUrl) {
      try {
        const url = new URL(window.location.href);
        const param = dayParamFor(index);
        if (param) url.searchParams.set("day", param);
        else url.searchParams.delete("day");
        // `null` state lets Next's patched replaceState adopt the new URL (a
        // later router.refresh, e.g. the language toggle, keeps ?day).
        window.history.replaceState(null, "", url);
      } catch {
        /* the tab still changes */
      }
    }
    // Tabs stuck at the top while far down the list: start the new day at its heading, right below the tabs.
    revealBelowTabs(panelRef.current);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === "ArrowRight" ? (index + 1) % days.length
        : event.key === "ArrowLeft" ? (index - 1 + days.length) % days.length
          : event.key === "Home" ? 0
            : event.key === "End" ? days.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    selectDay(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  function toggle(key: string) {
    const opening = !openKeys.includes(key);
    const phone = typeof window !== "undefined" && window.matchMedia?.(PHONE_QUERY).matches;
    setOpenKeys((keys) => (!opening ? keys.filter((k) => k !== key) : phone ? [key] : [...keys, key]));
    setLastOpened(opening ? key : null);
  }

  return (
    <div className="min-w-0" data-twa-programme>
      {!isRichTextEmpty(notes) && <Notes notes={notes} lang={lang} />}

      {beforeDays}

      {!day ? (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center text-sm text-subtle-foreground">
          {t(lang, "prog.noExercises")}
        </p>
      ) : (
        <>
          {days.length > 1 && (
            <nav
              ref={navRef}
              aria-label={t(lang, "prog.days")}
              // Fully opaque: nothing of the row scrolling underneath may show through.
              className={`sticky top-0 z-20 mt-6 border-b border-border bg-background py-2.5 ${
                bleed ? "-mx-5 px-5 sm:-mx-8 sm:px-8" : ""
              }`}
            >
              <div
                role="tablist"
                aria-label={t(lang, "prog.days")}
                className="flex min-w-0 gap-1 overflow-x-auto rounded-xl bg-pill p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {days.map((d, index) => (
                  <button
                    key={index}
                    id={`${id}-tab-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={index === dayIndex}
                    aria-controls={`${id}-panel`}
                    tabIndex={index === dayIndex ? 0 : -1}
                    onClick={() => selectDay(index)}
                    onKeyDown={(event) => onTabKeyDown(event, index)}
                    className={`min-h-11 max-w-64 flex-none truncate rounded-lg px-3.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                      index === dayIndex ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    }`}
                    title={d.title}
                  >
                    {d.title}
                  </button>
                ))}
              </div>
            </nav>
          )}

          <section
            ref={panelRef}
            id={`${id}-panel`}
            role={days.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={days.length > 1 ? `${id}-tab-${dayIndex}` : undefined}
            className="mt-5 min-w-0 scroll-mt-20"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words font-display text-[22px] font-extrabold leading-tight text-foreground [overflow-wrap:anywhere]">
                  {day.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{t(lang, "view.tapHint")}</p>
              </div>
              {/* Reserved for a future "Start workout" button (not rendered yet). */}
              <div data-twa-slot="start-workout" className="min-h-11 flex-none" aria-hidden />
            </div>

            <ol key={dayIndex} className="mt-3.5 overflow-hidden rounded-2xl border border-border bg-surface">
              {day.exercises.map((exercise, index) => (
                <Row
                  key={exercise.key}
                  exercise={exercise}
                  number={index + 1}
                  first={index === 0}
                  open={openKeys.includes(exercise.key)}
                  onToggle={() => toggle(exercise.key)}
                  rowRef={(el) => {
                    if (el) rowRefs.current.set(exercise.key, el);
                    else rowRefs.current.delete(exercise.key);
                  }}
                  lang={lang}
                />
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}

function Notes({ notes, lang }: { notes: string | null; lang: Lang }) {
  const long = useMemo(() => richTextToPlain(notes).length > NOTES_FOLD_CHARS, [notes]);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const folded = long && !expanded;
  return (
    <section className="mt-5 min-w-0 rounded-2xl bg-brand-tint p-4 sm:p-5" data-twa-notes>
      <p className="text-sm font-bold text-brand">{t(lang, "prog.notesFrom")}</p>
      <div
        id={bodyId}
        className={`relative mt-1.5 ${folded ? "max-h-[7.4rem] overflow-hidden" : ""}`}
      >
        <RichText value={notes} size="base" className="text-foreground" />
        {folded && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-brand-tint to-transparent"
          />
        )}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {expanded ? t(lang, "view.showLess") : t(lang, "view.readMore")}
        </button>
      )}
    </section>
  );
}

function Row({
  exercise,
  number,
  first,
  open,
  onToggle,
  rowRef,
  lang,
}: {
  exercise: ViewExercise;
  number: number;
  first: boolean;
  open: boolean;
  onToggle: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  lang: Lang;
}) {
  const panelId = useId();
  const content = useMemo(() => coachingContent(exercise.instructions), [exercise.instructions]);
  const hasVideo = Boolean(exercise.videoId);
  const expandable = hasVideo || Boolean(exercise.externalUrl) || content.sections.length > 0;

  const head = (
    <>
      <span className="w-6 flex-none text-[13px] tabular-nums text-subtle-foreground">{number}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
          {exercise.name}
        </span>
        {(exercise.dose || content.optional) && (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {exercise.dose && (
              <span className="break-words text-sm font-bold tabular-nums text-brand [overflow-wrap:anywhere]">{exercise.dose}</span>
            )}
            {content.optional && (
              <span
                className="rounded-full border border-border px-2 py-px text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
                data-twa-optional
              >
                {t(lang, "view.optional")}
              </span>
            )}
          </span>
        )}
      </span>
      {hasVideo && !open && (
        <span aria-hidden className="flex h-[34px] w-14 flex-none items-center justify-center rounded-lg border border-border bg-video-tile">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-play-badge">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      )}
      {expandable && (
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 flex-none text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      )}
    </>
  );

  return (
    <li ref={rowRef} className={`scroll-mt-20 ${first ? "" : "border-t border-border"}`} data-twa-row>
      {expandable ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-h-[58px] w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-pill/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
        >
          {head}
        </button>
      ) : (
        <div className="flex min-h-[58px] min-w-0 items-center gap-3 px-3.5 py-2.5">{head}</div>
      )}
      {expandable && (
        <div id={panelId} hidden={!open}>
          {open && (
            <div className="space-y-4 px-3.5 pb-5 sm:pl-[3.25rem]" data-twa-panel>
              {exercise.videoId && (
                <div className="max-w-xl space-y-1.5">
                  <YouTubeEmbed
                    id={exercise.videoId}
                    title={exercise.name}
                    playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
                  />
                  <p className="text-xs text-muted-foreground">{t(lang, "view.playsInline")}</p>
                </div>
              )}
              {exercise.externalUrl && (
                <a
                  href={exercise.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand"
                >
                  {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
                </a>
              )}
              <CoachingView content={content} lang={lang} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
