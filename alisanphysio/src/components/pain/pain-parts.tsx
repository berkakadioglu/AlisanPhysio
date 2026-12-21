"use client";

/** "Hurts?" on the workout deck: the pill, the line above the exercise, the sheet, and the rows after the workout. */
import { useId, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import { PAIN_LEVELS, type PainChoice, type PainLevel, type PainReport } from "@/lib/pain";
import type { ViewExercise } from "@/lib/programme-view";
import { WORDS_MAX } from "@/lib/records";
import CoachAvatar from "@/components/client-home/coach-avatar";
import Sheet, { SHEET_BUTTON_MAIN, SHEET_BUTTON_QUIET } from "@/components/sheet";
import type { Arrival } from "./use-pain";
import styles from "./pain.module.css";

export function HurtsPill({ lang, reported, onOpen }: { lang: Lang; reported: boolean; onOpen: () => void }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className={styles.pill} data-twa-on={reported || undefined} data-twa-hurts>
      <CoachAvatar className="size-8 text-[16px]" />
      {t(lang, reported ? "pain.reported" : "pain.hurts")}
    </button>
  );
}

/** One, two or three bars. */
export function LevelBars({ level }: { level: PainLevel }) {
  const filled = PAIN_LEVELS.indexOf(level) + 1;
  return (
    <span aria-hidden className={styles.bars}>
      {PAIN_LEVELS.map((l, i) => (
        <i key={l} data-twa-on={i < filled || undefined} />
      ))}
    </span>
  );
}

/** What stands above an exercise: skipped or changed by Alişan, or how it went last time. */
export function ExerciseNote({
  lang,
  exercise,
  now,
  before,
  onFine,
  onStill,
}: {
  lang: Lang;
  exercise: ViewExercise;
  now: PainReport | null;
  before: PainReport | null;
  /** Without them (the staff preview) the question has no buttons. */
  onFine?: () => void;
  onStill?: () => void;
}) {
  const answer = (now ?? before)?.answer ?? null;
  if (exercise.off) {
    return (
      <div className={styles.note} data-twa-note="off">
        <CoachAvatar className="size-[34px] text-[17px]" />
        <div className={styles.said}>
          <b>{t(lang, "adjust.skipped")}</b>
          <p className="whitespace-pre-line">{answer ?? t(lang, "adjust.goOn")}</p>
        </div>
      </div>
    );
  }
  if (before) {
    return (
      <div className={styles.note} data-twa-note="before">
        <CoachAvatar className="size-[34px] text-[17px]" />
        <div className={styles.said}>
          <p className="whitespace-pre-line">{answer ?? t(lang, `pain.last.${before.level}`)}</p>
          {onFine && onStill && (
            <div className={styles.answers}>
              <button type="button" onClick={onFine}>
                {t(lang, "pain.fine")}
              </button>
              <button type="button" onClick={onStill}>
                {t(lang, "pain.still")}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
  if (!exercise.was && !answer) return null;
  return (
    <div className={styles.note} data-twa-note={answer ? "answer" : "changed"}>
      {answer && <CoachAvatar className="size-[34px] text-[17px]" />}
      <div className={styles.said}>
        {answer ? (
          <p className="whitespace-pre-line">{answer}</p>
        ) : (
          <>
            <b>{t(lang, "adjust.changed")}</b>
            <p>{t(lang, "adjust.was", { name: exercise.was ?? "" })}</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * One tap says how much it hurts and is saved; then the advice and what to do
 * now. `words` is the same report after the workout: a few words, if wanted.
 */
export function PainSheet({
  lang,
  report,
  words,
  arrival,
  onLevel,
  onChoice,
  onWords,
  onRemove,
  onClose,
}: {
  lang: Lang;
  report: PainReport | null;
  words: boolean;
  arrival: Arrival;
  onLevel: (level: PainLevel) => void;
  onChoice: (choice: PainChoice) => void;
  onWords: (words: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [again, setAgain] = useState(false);
  /** Opened again: a report that stood there already can be taken back. */
  const [reopened] = useState(report !== null);
  const [text, setText] = useState(report?.words ?? "");
  const wordsId = useId();
  const picking = !report || again;
  const lead = <CoachAvatar className="size-[52px] text-[26px]" />;

  function close() {
    if (words && report && text.trim() !== (report.words ?? "")) onWords(text.trim());
    onClose();
  }

  if (picking) {
    return (
      <Sheet
        title={t(lang, "pain.howMuch")}
        below={<p className="mt-1 text-[15.5px] text-foreground">{t(lang, "pain.stopFirst")}</p>}
        lead={lead}
        step="level"
        closeLabel={t(lang, "deck.close")}
        onClose={close}
      >
        <div className={styles.levels}>
          {PAIN_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={report ? report.level === level : undefined}
              onClick={() => {
                onLevel(level);
                setAgain(false);
              }}
              data-twa-level={level}
            >
              <LevelBars level={level} />
              {t(lang, `pain.${level}`)}
            </button>
          ))}
        </div>
        <p className={styles.fine}>{t(lang, "pain.oneTap")}</p>
        <p className={`${styles.fine} ${styles.doctor}`}>{t(lang, "pain.doctor")}</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={t(lang, `pain.is.${report.level}`)}
      below={
        <button type="button" onClick={() => setAgain(true)} className={styles.link}>
          {t(lang, "pain.change")}
        </button>
      }
      lead={lead}
      step={`advice-${report.level}`}
      closeLabel={t(lang, "deck.close")}
      onClose={close}
    >
      <div className={styles.advice}>
        <p>{t(lang, `pain.advice.${report.level}`)}</p>
        {report.level === "stopped" && <p className="mt-2 font-semibold">{t(lang, "pain.doctor")}</p>}
      </div>
      {words ? (
        <>
          <label htmlFor={wordsId} className="sr-only">
            {t(lang, "pain.words")}
          </label>
          <textarea
            id={wordsId}
            rows={2}
            maxLength={WORDS_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t(lang, "pain.words")}
            className={styles.words}
          />
          <button type="button" onClick={close} className={SHEET_BUTTON_MAIN}>
            {t(lang, "pain.done")}
          </button>
        </>
      ) : report.level === "little" ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => onChoice("slower")} className={SHEET_BUTTON_MAIN}>
            {t(lang, "pain.slower")}
          </button>
          <button type="button" onClick={() => onChoice("skip")} className={SHEET_BUTTON_QUIET}>
            {t(lang, "pain.skip")}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => onChoice("skip")} className={SHEET_BUTTON_MAIN}>
          {t(lang, "pain.skip")}
        </button>
      )}
      <p role="status" className={styles.fine} data-twa-arrival={arrival}>
        {t(lang, `pain.${arrival}`)}
      </p>
      {reopened && (
        <button type="button" onClick={onRemove} className={`${styles.link} mx-auto block`}>
          {t(lang, "pain.remove")}
        </button>
      )}
    </Sheet>
  );
}

/** After the workout: each report of today, open for a few words. */
export function PainRow({ lang, report, onOpen }: { lang: Lang; report: PainReport; onOpen: () => void }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className={styles.row} data-twa-pain-row>
      <CoachAvatar className="size-10 text-[20px]" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold [overflow-wrap:anywhere]">
          {t(lang, "pain.line", { name: report.name, level: t(lang, `pain.${report.level}.low`) })}
        </span>
        <span className="block text-sm text-muted-foreground">{t(lang, report.words ? "pain.toast" : "pain.addWords")}</span>
      </span>
    </button>
  );
}
