/**
 * The deck's wording, pure (no React, no DOM, no clock of its own): the dose
 * as large numbers and as one line, the set button's label, the lists of names
 * on Finish. tests/deck.test.cjs drives every helper.
 */
import { t, type Lang } from "@/lib/i18n";
import {
  currentUnit,
  isComplete,
  isTimed,
  tickLayout,
  timerView,
  type ExerciseAsk,
  type WorkoutSession,
} from "@/lib/workout";

const dash = (amount: string) => amount.replace(/-/g, "–");
const unitWord = (lang: Lang, unit: "sec" | "min" | null) => t(lang, unit === "min" ? "deck.unit.min" : "deck.unit.sec");

export interface DoseStat {
  /** The large khaki part: "3", "8–12", "Each". */
  value: string;
  /** The small word under it: "sets", "reps", "side" ("" for a free text). */
  label: string;
  /** Words Alişan wrote himself ("to failure"): shown smaller, they can be long. */
  text?: boolean;
}

/** The dose in large numbers: "3 sets · 8–12 reps · Each side", or "Your own pace". */
export function doseStats(lang: Lang, ask: ExerciseAsk): DoseStat[] {
  const out: DoseStat[] = [];
  const reps = ask.kind === "reps" || ask.kind === "reps_hold";
  if (reps || ask.sets > 1) out.push({ value: String(ask.sets), label: t(lang, ask.sets > 1 ? "deck.stat.sets" : "deck.stat.set") });
  if (reps && ask.amount) out.push({ value: dash(ask.amount), label: t(lang, "deck.stat.reps") });
  if (ask.kind === "time" && ask.amount) out.push({ value: dash(ask.amount), label: unitWord(lang, ask.unit) });
  if (ask.kind === "free" && ask.free) out.push({ value: ask.free, label: "", text: true });
  if (ask.hold) out.push({ value: dash(ask.hold), label: t(lang, "deck.stat.hold", { unit: unitWord(lang, ask.holdUnit) }) });
  if (ask.side) out.push({ value: t(lang, "deck.stat.each"), label: t(lang, "deck.stat.side") });
  if (out.length === 0) out.push({ value: t(lang, "deck.stat.your"), label: t(lang, "deck.stat.ownPace") });
  return out;
}

/** The dose on one line, for lists: "3 × 8–12 reps each side", "30–45 sec", "At your own pace". `one`: say "1 ×" too. */
export function doseLine(lang: Lang, ask: ExerciseAsk, one = true): string {
  const reps = ask.kind === "reps" || ask.kind === "reps_hold";
  let what = "";
  if (reps && ask.amount) what = `${dash(ask.amount)} ${t(lang, "deck.stat.reps")}`;
  else if (ask.kind === "time" && ask.amount) what = `${dash(ask.amount)} ${unitWord(lang, ask.unit)}`;
  else if (ask.kind === "free") what = ask.free;
  if (ask.hold) what += `, ${dash(ask.hold)} ${t(lang, "deck.stat.hold", { unit: unitWord(lang, ask.holdUnit) })}`;
  if (what && ((reps && one) || ask.sets > 1)) what = `${ask.sets} × ${what}`;
  else if (!what && ask.sets > 1) what = `${ask.sets} ${t(lang, "deck.stat.sets")}`;
  if (ask.side) what = what ? `${what} ${t(lang, "deck.eachSide")}` : t(lang, "deck.eachSide");
  return what || t(lang, "deck.ownPace");
}

/** A half-done exercise in the list: "1 of 3 sets done", or its sides when the timer asks for each. */
export function partDone(lang: Lang, ask: ExerciseAsk, ticks: number): string {
  return t(lang, ask.timedSides === 2 ? "deck.sidesDone" : "deck.setsDone", { n: Math.min(ticks, ask.units), total: ask.units });
}

/** m:ss, or h:mm:ss from an hour on. Counting down rounds up (never 0:00 before it is done). */
export function formatClock(ms: number, roundUp = false): string {
  const total = Math.max(0, roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  const rest = `${h ? pad(Math.floor((total % 3600) / 60)) : Math.floor(total / 60)}:${pad(total % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

const sideWord = (lang: Lang, side: 0 | 1) => t(lang, side === 0 ? "deck.left" : "deck.right");

/** "Left side", or "Set 2, left side" when a timed each side has sets; "Set 2" for sets of a hold. */
function unitName(lang: Lang, ask: ExerciseAsk, unit: { side: 0 | 1; set: number }): string {
  const side = sideWord(lang, unit.side);
  switch (tickLayout(ask)) {
    case "sides":
      return side;
    case "set-sides":
      return t(lang, "deck.setSide", { n: unit.set, side: side.charAt(0).toLocaleLowerCase(lang) + side.slice(1) });
    case "sets":
      return t(lang, "deck.setN", { n: unit.set });
    default:
      return "";
  }
}

export interface SetButtonText {
  icon: "check" | "play" | "pause" | null;
  /** The small line ("Left side", "Paused", "Set"), or "". */
  pre: string;
  /** The word or number that rolls when it changes. */
  value: string;
  /** `value` is a number: large, in the display face. */
  big: boolean;
  /** The button's accessible name. */
  aria: string;
}

/** What the set button says while its exercise still asks for something. */
export function setButtonText(lang: Lang, s: WorkoutSession, asks: readonly ExerciseAsk[], position: number, now: number): SetButtonText {
  const ask = asks[position];
  const unit = currentUnit(s, asks, position);
  const name = unitName(lang, ask, unit);
  if (isTimed(ask) && !isComplete(s, asks, position)) {
    const timer = timerView(s, asks, position, now);
    if (timer.phase === "prep") {
      const pre = name ? t(lang, "deck.unitIn", { unit: name }) : t(lang, "deck.startsIn");
      const value = String(Math.max(1, Math.ceil(timer.leftMs / 1000)));
      return { icon: null, pre, value, big: true, aria: `${pre} ${value}. ${t(lang, "deck.startNow")}` };
    }
    if (timer.phase === "idle") {
      const value = `${dash(ask.amount ?? "")} ${unitWord(lang, ask.unit)}`;
      return {
        icon: "play",
        pre: name || t(lang, "deck.startTimer"),
        value,
        big: false,
        aria: `${t(lang, "deck.startTimer")}${name ? `, ${name}` : ""}, ${value}`,
      };
    }
    const paused = timer.phase === "paused";
    const value = formatClock(timer.leftMs, true);
    const pre = paused ? t(lang, "deck.paused") : name || t(lang, "deck.timer");
    return {
      icon: paused ? "play" : "pause",
      pre,
      value,
      big: true,
      aria: `${pre} ${value}. ${t(lang, paused ? "deck.resume" : "deck.pause")}`,
    };
  }
  if (ask.units > 1) {
    return {
      icon: "check",
      pre: t(lang, "deck.set"),
      value: String(unit.set),
      big: true,
      aria: t(lang, "deck.setAria", { n: unit.set, total: ask.units }),
    };
  }
  const value = t(lang, "deck.markDone");
  return { icon: "check", pre: "", value, big: false, aria: value };
}

/** Three names, then "and more": "Cat-Cow, Hip Switch, Row and more". */
export function nameList(lang: Lang, names: readonly string[]): string {
  const first = names.slice(0, 3).join(", ");
  return names.length > 3 ? t(lang, "deck.andMore", { names: first }) : first;
}
