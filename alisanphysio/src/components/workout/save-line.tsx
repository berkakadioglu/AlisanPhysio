"use client";

/** What became of the last tick, in one small line (lib/save-state). */
import { useEffect, useState } from "react";
import { Check, Smartphone } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { ANSWER_MS, isWorrying, saveState, WELCOME_MS } from "@/lib/save-state";
import { hasTicks, type WorkoutSession } from "@/lib/workout";
import styles from "../deck/deck.module.css";

/** What the outbox knows; null where nothing goes to the account. */
export interface AccountNews {
  /** Per workout: the last change the account confirmed. */
  saved: ReadonlyMap<string, number>;
  /** The last try did not get through. */
  trouble: boolean;
}

export default function SaveLine({
  lang,
  session,
  preview,
  onPhone,
  account,
  welcome,
  onWelcomed,
}: {
  lang: Lang;
  session: WorkoutSession;
  preview: boolean;
  onPhone: boolean;
  account: AccountNews | null;
  /** The page was loaded into this workout, and the client has not been told yet. */
  welcome: boolean;
  onWelcomed: () => void;
}) {
  const { changedAt } = session;
  const savedAt = (session.id && account?.saved.get(session.id)) || null;
  /** The change that has waited long enough for an answer. */
  const [late, setLate] = useState<number | null>(null);
  useEffect(() => {
    if (changedAt === null) return;
    const id = window.setTimeout(() => setLate(changedAt), ANSWER_MS);
    return () => window.clearTimeout(id);
  }, [changedAt]);
  useEffect(() => {
    if (!welcome) return;
    const id = window.setTimeout(onWelcomed, WELCOME_MS);
    return () => window.clearTimeout(id);
  }, [welcome, onWelcomed]);

  const state = saveState({
    preview,
    ticked: hasTicks(session),
    changedAt,
    onPhone,
    toAccount: account !== null,
    savedAt,
    waiting: late !== changedAt && !account?.trouble,
    welcome,
  });
  const text = state && t(lang, `deck.save.${state}`);
  const Icon = state === "saved" || state === "back" ? Check : state === "phone" ? Smartphone : null;
  return (
    <>
      {text && (
        <p key={state} className={styles.save} data-twa-save={state}>
          {Icon && <Icon aria-hidden strokeWidth={state === "phone" ? 2.4 : 3} />}
          <span>{text}</span>
        </p>
      )}
      <span role="status" className="sr-only">
        {isWorrying(state) ? text : ""}
      </span>
    </>
  );
}
