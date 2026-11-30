"use client";

/**
 * Workout mode's rows of the programme list (components/programme-view): the
 * running day's rows with their ticks, ring timer, Up next card and skipped
 * optional rows. A collapsed row ends in the quick tick circle (all its units
 * or none, without opening it); its thumbnail and head open it.
 */
import { t, type Lang } from "@/lib/i18n";
import type { ViewDay } from "@/lib/programme-view";
import { isComplete, timedUnit, timerState, upNextFraction, upNextView } from "@/lib/workout";
import type { ProgrammeWorkout, WorkoutRun } from "./use-programme-workout";
import ExerciseThumb from "./thumb";
import TickButtons from "./tick-buttons";
import RingTimer from "./ring-timer";
import UpNextCard from "./up-next-card";
import QuickTick from "./quick-tick";
import { RowHeadText, RowShell, SkippedRow, WorkoutRowBody, type RowGutter } from "./workout-row";
import { doseLine } from "./workout-text";

/** Workout mode: the running day's rows (ticks, ring timer, Up next card, skipped optional rows). */
export default function WorkoutRows({
  lang,
  day,
  dayIndex,
  run,
  workout,
  gutter,
  registerRow,
}: {
  lang: Lang;
  day: ViewDay;
  dayIndex: number;
  run: WorkoutRun;
  workout: ProgrammeWorkout;
  gutter: RowGutter;
  registerRow: (key: string, el: HTMLLIElement | null) => void;
}) {
  const s = run.session;
  const asks = workout.asks[dayIndex] ?? [];
  const now = Math.max(workout.now, s.startedAt);
  const card = upNextView(s, asks);
  const held = s.upNext?.held ?? true;
  const hold = () => workout.act({ type: "hold" });

  return (
    <>
      {day.exercises.map((exercise, i) => {
        const ask = asks[i];
        if (!ask) return null;
        const first = i === 0;
        if (s.hidden[i]) {
          return (
            <SkippedRow
              key={exercise.key}
              lang={lang}
              name={exercise.name}
              first={first}
              gutter={gutter}
              onUndo={() => workout.act({ type: "unhide", position: i })}
            />
          );
        }
        const count = s.ticks[i] ?? 0;
        const complete = isComplete(s, asks, i);
        const open = s.open === i;
        const timer = ask.kind === "time" ? timerState(s, asks, i, now) : null;
        const myCard = open && card && card.from === i ? card : null;
        const target = myCard && myCard.target !== null ? (day.exercises[myCard.target] ?? null) : null;
        const leftover = myCard && myCard.leftover !== null ? (day.exercises[myCard.leftover] ?? null) : null;
        return (
          <RowShell
            key={exercise.key}
            rowRef={(el) => registerRow(exercise.key, el)}
            first={first}
            tinted={Boolean(myCard) || timer?.phase === "extra"}
            gutter={gutter}
            expandable
            open={open}
            onToggle={() => workout.toggle(i)}
            thumb={
              <ExerciseThumb
                videoId={exercise.videoId}
                complete={complete}
                onPlay={() => workout.open(i)}
                playLabel={t(lang, "prog.playVideo", { name: exercise.name })}
              />
            }
            head={
              <RowHeadText
                lang={lang}
                name={exercise.name}
                dose={doseLine(lang, exercise.dose)}
                optional={ask.optional}
                complete={complete}
                partial={!open && count > 0 && !complete ? t(lang, "wo.partial", { n: count, total: ask.units }) : null}
              />
            }
            trailing={
              open ? undefined : (
                <QuickTick lang={lang} name={exercise.name} done={complete} onPress={() => workout.quickTick(i)} />
              )
            }
          >
            <WorkoutRowBody
              lang={lang}
              exercise={exercise}
              ask={ask}
              gutter={gutter}
              onHowTo={hold}
              ring={
                timer && (
                  <RingTimer
                    lang={lang}
                    ask={ask}
                    state={timer}
                    unit={timedUnit(s, asks, i)}
                    ticks={count}
                    onPress={() => workout.ring(i)}
                  />
                )
              }
              ticks={<TickButtons lang={lang} ask={ask} count={count} onTick={(box) => workout.tick(i, box)} />}
              skip={
                ask.optional && !complete && !myCard ? (
                  <button
                    type="button"
                    onClick={() => workout.act({ type: "skipOptional", position: i })}
                    className="-mt-1.5 inline-flex min-h-11 items-center self-start text-sm font-semibold text-muted-foreground underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    {t(lang, "wo.skipToday")}
                  </button>
                ) : null
              }
              card={
                myCard && (
                  <UpNextCard
                    lang={lang}
                    kind={myCard.kind}
                    target={target}
                    leftoverName={leftover?.name ?? null}
                    fraction={workout.reducedMotion ? 0 : upNextFraction(s, asks, now)}
                    counting={myCard.counts && !held && !workout.reducedMotion}
                    onNotYet={workout.notYet}
                    onPause={workout.pauseUpNext}
                    onResume={workout.resumeUpNext}
                    onNext={workout.next}
                    // lib's next finishes when nothing is left below (last-done, leftover): the same double tap guard.
                    onFinish={workout.next}
                    onSkipOptional={() => {
                      if (myCard.target !== null) workout.act({ type: "skipOptional", position: myCard.target });
                    }}
                    onDoIt={() => {
                      if (myCard.target !== null) workout.act({ type: "acceptOptional", position: myCard.target });
                    }}
                    onGoBack={() => {
                      if (myCard.leftover !== null) workout.act({ type: "open", position: myCard.leftover });
                    }}
                  />
                )
              }
            />
          </RowShell>
        );
      })}
    </>
  );
}
