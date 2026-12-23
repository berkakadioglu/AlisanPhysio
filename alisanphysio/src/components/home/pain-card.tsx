"use client";

import { useId, useState } from "react";
import { PAIN_LEVELS, type PainLevel } from "@/lib/pain";
import type { Move } from "@/lib/figure";
import Figure from "./figure";
import styles from "./home.module.css";

export interface PainWords {
  question: string;
  from: string;
  /** The level in the app's own words, and Alişan's sample answer to it. */
  answers: Record<PainLevel, { level: string; text: string; move: Move; name: string; note: string }>;
}

const FRAME = { width: 330, height: 460, below: 24 };

/** "Does the back squat hurt?": a sample of the app's pain report. Nothing is saved or sent. */
export default function PainCard({ words }: { words: PainWords }) {
  const [level, setLevel] = useState<PainLevel>("lot");
  const questionId = useId();
  const answer = words.answers[level];

  return (
    <div className={`${styles.card} ${styles.pain}`}>
      <p id={questionId} className={styles.question}>
        {words.question}
      </p>
      <div role="group" aria-labelledby={questionId} className={styles.levels}>
        {PAIN_LEVELS.map((one) => (
          <button key={one} type="button" aria-pressed={one === level} onClick={() => setLevel(one)}>
            {words.answers[one].level}
          </button>
        ))}
      </div>
      <div className={styles.bubble}>
        <em>{words.from}</em>
        <div className={styles.answer}>
          <p aria-live="polite">{answer.text}</p>
          {/* The room of the longest answer, so the page below never moves. */}
          {PAIN_LEVELS.map((one) => (
            <p key={one} aria-hidden>
              {words.answers[one].text}
            </p>
          ))}
        </div>
      </div>
      <div className={styles.swap}>
        <div>
          <Figure move={answer.move} frame={FRAME} />
        </div>
        <p>
          {answer.name}
          <small>{answer.note}</small>
        </p>
      </div>
    </div>
  );
}
