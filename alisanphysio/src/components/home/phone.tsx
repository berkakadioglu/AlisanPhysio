"use client";

import { useEffect, useState } from "react";
import {
  isFinished, openOnPhone, PHONE_MOVES, PHONE_SETS, PHONE_START, phoneButton, phoneClock, tapPhone, type PhoneMove,
} from "@/lib/home-phone";
import Figure from "./figure";
import MovingFigure from "./moving-figure";
import styles from "./phone.module.css";

export interface PhoneWords {
  label: string;
  hint: string;
  yours: string;
  day: string;
  set: string;
  sets: string;
  reps: string;
  next: string;
  again: string;
  finished: string;
  exercises: Record<PhoneMove, { name: string; reps: number; cue: string }>;
}

/** Where each small picture stands still. */
const SMALL: Record<PhoneMove, number> = { squat: 0.95, hinge: 0.8, lunge: 0.9, press: 0.4 };
const SMALL_FRAME = { width: 330, height: 460, below: 24 };
const LARGE_FRAME = { width: 440, height: 412, below: 22 };
/** The bar goes over the head. */
const TALL_FRAME = { width: 440, height: 478, below: 22 };

/**
 * The phone in the hero: do a set, then the next one. A sample inside the
 * page: it keeps nothing, sends nothing and has nothing to do with the app's
 * own workout. The steps are in lib/home-phone.ts. `cta` is the booking
 * button's label; null for a client, who has a program already.
 */
export default function Phone({ words, cta }: { words: PhoneWords; cta: string | null }) {
  const [state, setState] = useState(PHONE_START);
  const [now, setNow] = useState(0);
  const running = state.startedAt !== null && state.endedAt === null;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);

  const exercise = words.exercises[state.open];
  const button = phoneButton(state);
  const label = button.does === "set" ? words.set.replace("{n}", String(button.set)) : words[button.does];

  function tap() {
    const at = Date.now();
    setNow(at);
    setState((current) => tapPhone(current, at));
  }

  return (
    <div className={styles.try}>
      <section className={styles.stage} aria-label={words.label}>
        <p className={styles.hint} aria-live="polite">
          {state.finishedOne && cta ? words.yours : words.hint}
        </p>
        <div className={styles.phone}>
          <div className={styles.screen}>
            <div className={styles.top}>
              <b>{words.day}</b>
              <span>{phoneClock(state, now)}</span>
            </div>
            <div className={styles.small}>
              {PHONE_MOVES.map((move) => {
                const done = isFinished(state, move);
                return (
                  <button
                    key={move}
                    type="button"
                    aria-pressed={move === state.open}
                    aria-label={done ? `${words.exercises[move].name}, ${words.finished}` : words.exercises[move].name}
                    data-done={done || undefined}
                    onClick={() => setState((current) => openOnPhone(current, move))}
                  >
                    <Figure move={move} at={SMALL[move]} frame={SMALL_FRAME} />
                  </button>
                );
              })}
            </div>
            <div className={styles.picture}>
              <MovingFigure move={state.open} frame={state.open === "press" ? TALL_FRAME : LARGE_FRAME} />
            </div>
            <div className={styles.about}>
              <p className={styles.name}>{exercise.name}</p>
              <p className={styles.dose}>
                <span>
                  {PHONE_SETS} <small>{words.sets}</small>
                </span>{" "}
                <span>
                  {exercise.reps} <small>{words.reps}</small>
                </span>
              </p>
              <p className={styles.cue}>{exercise.cue}</p>
            </div>
            <button type="button" className={styles.set} onClick={tap}>
              <i style={{ width: `${(state.sets[state.open] / PHONE_SETS) * 100}%` }} aria-hidden />
              <span>{label}</span>
            </button>
          </div>
        </div>
      </section>
      {/* Phones and tablets, where the hero's own button is out of sight by now. */}
      {state.finishedOne && cta && (
        <div className={styles.yours}>
          <p>{words.yours}</p>
          <a href="#book">{cta}</a>
        </div>
      )}
    </div>
  );
}
