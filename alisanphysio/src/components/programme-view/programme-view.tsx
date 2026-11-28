"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, VideoOff } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { coachingContent } from "@/lib/coaching-blocks";
import { dayParamFor } from "@/lib/share-link";
import type { ViewDay, ViewExercise } from "@/lib/programme-view";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import { youtubeListThumb } from "@/lib/youtube";
import RichText from "@/components/rich-text";
import YouTubeEmbed from "@/components/youtube-embed";
import WorkoutEntry from "@/components/workout/workout-entry";
import CoachingView from "./coaching-view";

/** Phones: only one exercise open at a time. */
const PHONE_QUERY = "(max-width: 767px)";
/** Notes longer than this start folded to a few lines, with "Read more". */
const NOTES_FOLD_CHARS = 320;
/** The row's 16:9 tile: 112×63 on phones, 144×81 from sm up (same size with or without a video). */
const TILE = "relative aspect-video w-[112px] flex-none overflow-hidden rounded-[10px] sm:w-[144px]";

function isPhone(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
}

/**
 * THE programme view, used in three places: the private link page
 * (/p/<token>), the client's own programme page and the staff "view as
 * client" preview. Notes in a khaki box, day tabs (sticky), the day's Start
 * workout entry, and a "video first" list: every row shows the video's real
 * thumbnail. Tapping the thumbnail opens the row AND plays the video (muted,
 * so iOS needs no second tap); tapping the name opens the row (video facade +
 * coaching text) without playing. No exercise totals anywhere. The selected
 * day lives in the URL as a NUMBER (?day=2), never as an id: day ids change on
 * every Save.
 */
export default function ProgrammeView({
  lang,
  notes,
  days,
  initialDay = 0,
  syncUrl = true,
  bleed = false,
  beforeDays,
  workoutScope,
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
  /**
   * Where the workout keeps its progress on this device: the program id on the
   * client's dashboard, a hash of the link token on the link page; null =
   * staff view-as-client, kept in memory only.
   */
  workoutScope?: string | null;
}) {
  const [dayIndex, setDayIndex] = useState(() => (initialDay >= 0 && initialDay < days.length ? initialDay : 0));
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [lastOpened, setLastOpened] = useState<string | null>(null);
  /** The row whose video plays (its thumbnail was tapped); closing that row stops it. */
  const [playingKey, setPlayingKey] = useState<string | null>(null);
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
    setPlayingKey(null);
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

  /**
   * Open a row; `play` (its thumbnail was tapped) also starts its video. On a
   * phone the previously open row closes, which unmounts (stops) its video;
   * any row that stays open but is no longer the playing one falls back to
   * its facade, so only one video ever plays.
   */
  function openRow(key: string, play: boolean) {
    const keys = isPhone() ? [key] : openKeys.includes(key) ? openKeys : [...openKeys, key];
    setOpenKeys(keys);
    setPlayingKey((current) => (play ? key : current && keys.includes(current) ? current : null));
    setLastOpened(key);
  }

  /** The workout opened above the list: close every row, which unmounts (stops) any playing video. */
  const closeRows = useCallback(() => {
    setOpenKeys([]);
    setPlayingKey(null);
    setLastOpened(null);
  }, []);

  /** The name area: open (without playing) or close the row; closing stops its video. */
  function toggle(key: string) {
    if (!openKeys.includes(key)) {
      openRow(key, false);
      return;
    }
    setOpenKeys((keys) => keys.filter((k) => k !== key));
    setPlayingKey((current) => (current === key ? null : current));
    setLastOpened(null);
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
            <h2 className="break-words font-display text-2xl font-extrabold leading-[1.1] text-foreground [overflow-wrap:anywhere]">
              {day.title}
            </h2>

            {/* Start workout (or the resume card), full width under the day title. */}
            <div className="mt-3.5">
              <WorkoutEntry
                key={dayIndex}
                lang={lang}
                day={day}
                dayNumber={dayIndex + 1}
                scope={workoutScope ?? null}
                onOpen={closeRows}
              />
            </div>

            <p className="mt-4 text-[13px] leading-snug text-muted-foreground">{t(lang, "view.tapHint")}</p>

            <ol key={dayIndex} className="mt-2 overflow-hidden rounded-2xl border border-border bg-surface">
              {day.exercises.map((exercise, index) => (
                <Row
                  key={exercise.key}
                  exercise={exercise}
                  first={index === 0}
                  open={openKeys.includes(exercise.key)}
                  playing={playingKey === exercise.key && openKeys.includes(exercise.key)}
                  onToggle={() => toggle(exercise.key)}
                  onPlay={() => openRow(exercise.key, true)}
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
  first,
  open,
  playing,
  onToggle,
  onPlay,
  rowRef,
  lang,
}: {
  exercise: ViewExercise;
  first: boolean;
  open: boolean;
  /** Open AND its thumbnail was tapped: the panel's player starts (muted) right away. */
  playing: boolean;
  /** The name area: open / close without playing. */
  onToggle: () => void;
  /** The thumbnail: open the row and play its video. */
  onPlay: () => void;
  rowRef: (el: HTMLLIElement | null) => void;
  lang: Lang;
}) {
  const panelId = useId();
  const content = useMemo(() => coachingContent(exercise.instructions), [exercise.instructions]);
  const videoId = exercise.videoId;
  const expandable = Boolean(videoId) || Boolean(exercise.externalUrl) || content.sections.length > 0;
  const playLabel = t(lang, "prog.playVideo", { name: exercise.name });

  const head = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="break-words text-[15px] font-semibold leading-[1.3] text-foreground [overflow-wrap:anywhere]">
          {exercise.name}
        </span>
        {exercise.dose && (
          <span className="break-words text-[13px] font-bold tabular-nums text-brand [overflow-wrap:anywhere]">{exercise.dose}</span>
        )}
        {content.optional && (
          <span
            className="self-start rounded-full border border-border px-2 py-px text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
            data-twa-optional
          >
            {t(lang, "view.optional")}
          </span>
        )}
      </span>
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
      <div className="flex min-w-0 items-center gap-3 px-3 py-2.5">
        {videoId ? (
          // One tap opens the row and plays the video (muted, so iOS needs no second tap).
          <button
            type="button"
            onClick={onPlay}
            aria-label={playLabel}
            className={`${TILE} group block bg-video-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={youtubeListThumb(videoId)}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
            <span
              aria-hidden
              className="absolute left-1/2 top-1/2 flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-play-badge shadow-sm transition group-hover:scale-110 motion-reduce:transition-none"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="ml-px h-3 w-3 text-play-badge-fg">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </button>
        ) : (
          // Same size as a thumbnail so the names stay aligned; not a button.
          <span
            className={`${TILE} flex flex-col items-center justify-center gap-1 border border-border bg-pill text-subtle-foreground`}
            data-twa-no-video
          >
            <VideoOff aria-hidden className="h-4 w-4" />
            <span className="text-[11px] font-medium leading-none">{t(lang, "view.noVideo")}</span>
          </span>
        )}

        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {head}
          </button>
        ) : (
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 self-stretch">{head}</div>
        )}
      </div>
      {expandable && (
        <div id={panelId} hidden={!open}>
          {open && (
            <div className="space-y-3 px-3 pb-4" data-twa-panel>
              {videoId && (
                <div className="max-w-xl space-y-1.5">
                  <YouTubeEmbed
                    // A thumbnail tap remounts the player straight into playing,
                    // and back to its facade when another row's video starts.
                    key={`${videoId}-${playing ? "play" : "facade"}`}
                    id={videoId}
                    title={exercise.name}
                    playLabel={playLabel}
                    mode="muted-loop"
                    soundOnLabel={t(lang, "wo.soundOn")}
                    muteLabel={t(lang, "wo.mute")}
                    autoplay={playing}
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
