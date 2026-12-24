"use client";

/**
 * One exercise of the deck: its still with a play button (the player appears
 * over exactly this place once the video plays), the name, the dose in large
 * numbers, the purpose and the cues. A vertical video stands at the left with
 * the name and the dose beside it.
 */
import { memo, useMemo, type CSSProperties, type UIEvent } from "react";
import { Play } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { PainReport } from "@/lib/pain";
import type { ViewExercise } from "@/lib/programme-view";
import { pageCoaching, type ExerciseAsk } from "@/lib/workout";
import { youtubeWatchUrl } from "@/lib/youtube";
import type { CoachingSection } from "@/lib/coaching-blocks";
import { doseStats } from "@/components/workout/workout-text";
import { ExerciseNote, HurtsPill } from "@/components/pain/pain-parts";
import CoachingView from "@/components/programme-view/coaching-view";
import WhatsAppIcon from "@/components/whatsapp-icon";
import { RichBlocks } from "@/components/rich-text";
import Still from "./still";
import styles from "./deck.module.css";

const CUES = "grid gap-2.5";
const CUE =
  "relative pl-5 before:absolute before:left-0.5 before:top-[0.55em] before:size-[7px] before:rounded-[2px] before:bg-brand before:content-['']";

/** Cues as square khaki bullets, everything else as the coaching view shows it. */
function HowTo({ sections, lang }: { sections: CoachingSection[]; lang: Lang }) {
  return (
    <>
      {sections.map((section, i) =>
        section.kind === "cues" ? (
          <RichBlocks
            key={i}
            blocks={section.part.blocks}
            size="base"
            className="text-foreground/90"
            listClassName={CUES}
            itemClassName={CUE}
          />
        ) : (
          <CoachingView key={i} content={{ optional: false, sections: [section] }} lang={lang} />
        ),
      )}
    </>
  );
}

export function Dose({ lang, ask }: { lang: Lang; ask: ExerciseAsk }) {
  return (
    <div className={styles.dose} data-twa-dose>
      {doseStats(lang, ask).map((stat, i) => (
        <p key={i}>
          <b className={stat.text ? styles.doseText : undefined}>{stat.value}</b>
          {stat.label && <span>{stat.label}</span>}
        </p>
      ))}
    </div>
  );
}

/** "Hurts?" on one exercise: this workout's report, or the last one while it still asks. */
export interface ExercisePain {
  now: PainReport | null;
  before: PainReport | null;
}

function DeckPage({
  lang,
  exercise,
  ask,
  position,
  current,
  loading,
  failed,
  onPlay,
  onAllSteps,
  onAskCoach,
  onSkip,
  skipped,
  pain,
  onHurts,
  onFine,
}: {
  lang: Lang;
  exercise: ViewExercise;
  ask: ExerciseAsk;
  /** Its place in the row of pages. */
  position: number;
  /** The exercise on the screen; its neighbours are drawn too, but can't be reached. */
  current: boolean;
  /** Its video was tapped and is on its way. */
  loading: boolean;
  /** Its video can't play inside another page. */
  failed: boolean;
  onPlay: () => void;
  onAllSteps: (key: string) => void;
  /** The address of Alişan's chat about an exercise; none in the staff preview. */
  onAskCoach?: (name: string) => string | null;
  /** An optional one that nothing was done of can be left out. */
  onSkip?: () => void;
  skipped: boolean;
  /** Null on the private link page. */
  pain: ExercisePain | null;
  /** Only where a report can be saved: never for staff or on the private link page. */
  onHurts?: (key: string) => void;
  onFine?: (key: string) => void;
}) {
  const coaching = useMemo(() => pageCoaching(exercise.instructions), [exercise.instructions]);
  const tall = exercise.vertical && Boolean(exercise.videoId);
  const head = (
    <>
      <h2 className={styles.name}>{exercise.name}</h2>
      {ask.optional && (
        <div className={styles.optional}>
          <span className={styles.chip}>{t(lang, skipped ? "deck.skipped" : "view.optional")}</span>
          {onSkip && (
            <button type="button" onClick={onSkip} data-twa-skip>
              {t(lang, "deck.skip")}
            </button>
          )}
        </div>
      )}
    </>
  );
  // While the last time's question stands there, its own buttons do the asking.
  const pill =
    onHurts && !exercise.off && !pain?.before ? (
      <HurtsPill lang={lang} reported={Boolean(pain?.now)} onOpen={() => onHurts(exercise.key)} />
    ) : null;
  const chat = onAskCoach?.(exercise.name) ?? null;
  return (
    <section
      aria-label={exercise.name}
      aria-hidden={!current || undefined}
      inert={!current}
      className={styles.page}
      style={{ "--i": position } as CSSProperties}
      data-twa-tall={tall || undefined}
      data-twa-off={ask.off || undefined}
      data-twa-page
    >
      <div className={styles.stage}>
        <div className={styles.picture} data-twa-picture>
          <Still videoId={exercise.videoId} vertical={tall} size="large" name={exercise.name} />
          {/* What Alişan skipped shows its picture only. */}
          {exercise.videoId && !failed && !exercise.off && (
            <button
              type="button"
              onClick={onPlay}
              aria-label={t(lang, loading ? "deck.videoLoading" : "deck.playVideo")}
              aria-busy={loading || undefined}
              className={styles.play}
              data-twa-loading={loading || undefined}
              data-twa-play
            >
              <i aria-hidden>
                <Play strokeWidth={0} fill="currentColor" />
              </i>
            </button>
          )}
          {failed && exercise.videoId && (
            <a href={youtubeWatchUrl(exercise.videoId)} target="_blank" rel="noopener noreferrer" className={styles.outside}>
              {t(lang, "deck.openYouTube")}
            </a>
          )}
        </div>
        {tall && (
          <div className={styles.beside}>
            <div>{head}</div>
            <Dose lang={lang} ask={ask} />
          </div>
        )}
      </div>
      <div className={styles.text} tabIndex={-1} onScroll={pill ? hideUnderPill : undefined} data-twa-pilled={pill ? true : undefined}>
        <div className={styles.column}>
          {pill && (
            <div className={styles.pillSpace} aria-hidden inert>
              {pill}
            </div>
          )}
          <ExerciseNote
            lang={lang}
            exercise={exercise}
            now={pain?.now ?? null}
            before={pain?.before ?? null}
            onFine={onFine && (() => onFine(exercise.key))}
            onStill={onHurts && (() => onHurts(exercise.key))}
          />
          {!tall && (
            <>
              {head}
              <Dose lang={lang} ask={ask} />
            </>
          )}
          {coaching.goal.length > 0 && (
            <RichBlocks blocks={coaching.goal} size="base" className={`${tall ? "" : "mt-4"} text-[17px] leading-[1.45] text-foreground`} />
          )}
          {coaching.tempo && (
            <p className={styles.tempo}>
              <b>{t(lang, "deck.tempo")}</b> {coaching.tempo}
            </p>
          )}
          {coaching.shown.length > 0 && (
            <div className="mt-3.5 space-y-4">
              <HowTo sections={coaching.shown} lang={lang} />
            </div>
          )}
          {(coaching.more || exercise.externalUrl || chat) && (
            <div className="mt-4 flex flex-wrap gap-2.5">
              {coaching.more && (
                <button type="button" onClick={() => onAllSteps(exercise.key)} className={styles.more}>
                  {t(lang, "deck.allSteps")}
                </button>
              )}
              {exercise.externalUrl && (
                <a href={exercise.externalUrl} target="_blank" rel="noopener noreferrer" className={styles.more}>
                  {t(lang, "prog.watchDemo")} <span aria-hidden>↗</span>
                </a>
              )}
              {chat && (
                <a href={chat} target="_blank" rel="noopener noreferrer" className={styles.more} data-twa-ask-coach>
                  <WhatsAppIcon className="size-[18px]" />
                  {t(lang, "deck.askCoach")}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      {pill && <div className={styles.pill}>{pill}</div>}
    </section>
  );
}

/** The first lines stand beside "Hurts?" and not under it: only this far may they move. */
const BESIDE_PX = 2;

/** Said on the element itself: a scroll is no reason to draw the page again. */
function hideUnderPill({ currentTarget: el }: UIEvent<HTMLDivElement>) {
  el.toggleAttribute("data-twa-moved", el.scrollTop > BESIDE_PX);
}

export default memo(DeckPage);

/** The whole how-to in the "All steps" sheet: numbered steps, then the rest. */
export function AllSteps({ lang, exercise }: { lang: Lang; exercise: ViewExercise }) {
  const { all } = pageCoaching(exercise.instructions);
  return (
    <div className="space-y-4">
      {all.map((section, i) =>
        section.kind === "cues" ? (
          <RichBlocks
            key={i}
            blocks={section.part.blocks}
            size="base"
            className="text-foreground"
            listClassName="list-decimal space-y-2.5 pl-6 marker:font-bold marker:text-brand"
            itemClassName="pl-1"
          />
        ) : (
          <CoachingView key={i} content={{ optional: false, sections: [section] }} lang={lang} />
        ),
      )}
    </div>
  );
}
