"use client";

/**
 * When Alişan is free: on or off, the days, from and until, saved with the tap.
 * What can't be saved is not taken over, and the line under it says why. How
 * long a call is and how far ahead it can be booked waits behind "Change".
 */
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Minus, Plus } from "lucide-react";
import { ACCOUNT_INPUT, AccountError, AccountField } from "@/app/admin/account-fields";
import { useNow } from "@/components/deck/use-now";
import Sheet, { SHEET_BUTTON_MAIN } from "@/components/sheet";
import { hoursInToronto, hourStep, shiftTime } from "@/lib/calls";
import { fmsSettingsProblem, type FmsProblem, type FmsSettings } from "@/lib/fms";
import { fmsCopy } from "@/lib/fms-copy";
import type { Lang } from "@/lib/i18n";
import { updateFmsSettings } from "./actions";
import styles from "./calls.module.css";

const ZONES = ["Europe/Istanbul", "America/Toronto", "Europe/London", "Europe/Berlin", "America/New_York", "America/Vancouver"];

type Said = "saving" | "saved" | FmsProblem | "error" | null;

/** "15:00:00" from the database → "15:00". */
const short = (s: FmsSettings): FmsSettings => ({ ...s, fms_window_start: s.fms_window_start.slice(0, 5), fms_window_end: s.fms_window_end.slice(0, 5) });

export default function Availability({ lang, settings, loadedAt }: { lang: Lang; settings: FmsSettings; loadedAt: number }) {
  const c = fmsCopy(lang).calls;
  const router = useRouter();
  const now = useNow(true, 60_000) || loadedAt;
  const [value, setValue] = useState(() => short(settings));
  const [said, setSaid] = useState<Said>(null);
  const [rest, setRest] = useState(false);
  const stored = useRef(value);
  /** The latest change that is not sent yet: quick taps go out as one. */
  const waiting = useRef<FmsSettings | null>(null);
  const sending = useRef(false);
  /** Something could not be taken over meanwhile: why stays there, also when the change before it arrives. */
  const refused = useRef(false);

  async function send() {
    if (sending.current) return;
    sending.current = true;
    while (waiting.current) {
      const next = waiting.current;
      waiting.current = null;
      const problem = await updateFmsSettings(next).catch(() => "error" as const);
      if (problem === null) stored.current = next;
      if (waiting.current) continue;
      if (problem !== null) setValue(stored.current);
      if (problem !== null || !refused.current) setSaid(problem ?? "saved");
    }
    sending.current = false;
    router.refresh();
  }

  /** False when it can't be saved like this; then nothing changes. */
  function change(part: Partial<FmsSettings>): boolean {
    const next = { ...value, ...part };
    const problem = fmsSettingsProblem(next);
    refused.current = problem !== null;
    if (problem) {
      setSaid(problem);
      return false;
    }
    setValue(next);
    setSaid("saving");
    waiting.current = next;
    void send();
    return true;
  }

  const step = hourStep(value.fms_slot_min);
  const there = hoursInToronto(value, now, lang);
  const clock = (time: string) => (lang === "tr" ? time : `${Number(time.slice(0, 2)) % 12 || 12}:${time.slice(3)}\u00a0${Number(time.slice(0, 2)) < 12 ? "AM" : "PM"}`);
  const shifted = (key: "fms_window_start" | "fms_window_end", by: number) => {
    const time = shiftTime(value[key], by);
    return time !== null && fmsSettingsProblem({ ...value, [key]: time }) === null ? time : null;
  };
  const hours = (key: "fms_window_start" | "fms_window_end", label: string) => {
    const [less, more] = [shifted(key, -step), shifted(key, step)];
    return (
      <div role="group" aria-label={label} className={styles.stepper} data-twa-hour={key === "fms_window_start" ? "from" : "until"}>
        <button type="button" disabled={less === null} aria-label={`${label}, ${c.earlierBy}`} onClick={() => less !== null && change({ [key]: less })}>
          <Minus aria-hidden />
        </button>
        <b aria-live="polite">{clock(value[key])}</b>
        <button type="button" disabled={more === null} aria-label={`${label}, ${c.laterBy}`} onClick={() => more !== null && change({ [key]: more })}>
          <Plus aria-hidden />
        </button>
      </div>
    );
  };

  return (
    <section aria-labelledby="twa-free" className={styles.free} data-twa-free>
      <h2 id="twa-free">{c.free}</h2>
      <button type="button" role="switch" aria-checked={value.fms_enabled} onClick={() => change({ fms_enabled: !value.fms_enabled })} className={styles.toggle} data-twa-taking>
        {c.taking}
        <span aria-hidden className={styles.switch}>
          <span />
        </span>
      </button>
      <div data-twa-off={!value.fms_enabled || undefined} className={styles.hours}>
        <div role="group" aria-label={c.days} className={styles.week}>
          {c.weekdaysShort.map((name, i) => {
            const on = value.fms_days.includes(i + 1);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                aria-label={c.weekdays[i]}
                onClick={() => change({ fms_days: on ? value.fms_days.filter((d) => d !== i + 1) : [...value.fms_days, i + 1].sort((a, b) => a - b) })}
              >
                {name}
              </button>
            );
          })}
        </div>
        <p className={styles.label}>{c.hours}</p>
        <div className={styles.steppers}>
          {hours("fms_window_start", c.from)}
          {hours("fms_window_end", c.until)}
        </div>
        {there && (
          <p className={styles.there} data-twa-there suppressHydrationWarning>
            {c.there2.replace("{from}", there.from).replace("{until}", there.until)} {there.hint && c[there.hint]}
          </p>
        )}
      </div>
      <p className={styles.rest}>
        {c.rest.replace("{min}", String(value.fms_slot_min)).replace("{hours}", String(value.fms_min_notice_hours)).replace("{days}", String(value.fms_horizon_days))}{" "}
        <button type="button" aria-haspopup="dialog" onClick={() => setRest(true)} data-twa-rest>
          {c.changeRest}
        </button>
      </p>
      <p role="status" className={styles.said} data-twa-said={said ?? undefined}>
        {said === "saved" && <Check aria-hidden strokeWidth={3} />}
        {said === null ? "" : said === "saving" || said === "saved" ? c[said] : c.problem[said]}
      </p>
      {rest && <RestSheet lang={lang} value={value} onSave={change} onClose={() => setRest(false)} />}
    </section>
  );
}

function RestSheet({ lang, value, onSave, onClose }: { lang: Lang; value: FmsSettings; onSave: (part: Partial<FmsSettings>) => boolean; onClose: () => void }) {
  const c = fmsCopy(lang).calls;
  const [form, setForm] = useState({
    fms_slot_min: String(value.fms_slot_min),
    fms_min_notice_hours: String(value.fms_min_notice_hours),
    fms_horizon_days: String(value.fms_horizon_days),
    timezone: value.timezone,
  });
  const [problem, setProblem] = useState<FmsProblem | null>(null);
  const number = (text: string) => (text.trim() === "" ? NaN : Number(text));
  function submit(event: FormEvent) {
    event.preventDefault();
    const part = {
      fms_slot_min: number(form.fms_slot_min),
      fms_min_notice_hours: number(form.fms_min_notice_hours),
      fms_horizon_days: number(form.fms_horizon_days),
      timezone: form.timezone.trim(),
    };
    const wrong = fmsSettingsProblem({ ...value, ...part });
    setProblem(wrong);
    if (!wrong && onSave(part)) onClose();
  }
  const field = (key: keyof typeof form, label: string, numbers = true) => (
    <AccountField label={label}>
      {(id) => (
        <input
          id={id}
          name={key}
          type="text"
          inputMode={numbers ? "numeric" : undefined}
          list={numbers ? undefined : "twa-call-zones"}
          autoComplete="off"
          value={form[key]}
          onChange={(event) => setForm({ ...form, [key]: event.target.value })}
          className={ACCOUNT_INPUT}
        />
      )}
    </AccountField>
  );
  return (
    <Sheet title={c.restTitle} closeLabel={c.close} onClose={onClose} keepOpen>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {field("fms_slot_min", c.length)}
        {field("fms_min_notice_hours", c.notice)}
        {field("fms_horizon_days", c.ahead)}
        {field("timezone", c.timezone, false)}
        <datalist id="twa-call-zones">
          {ZONES.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        {problem && <AccountError>{c.problem[problem]}</AccountError>}
        <button type="submit" className={SHEET_BUTTON_MAIN}>
          {c.save}
        </button>
      </form>
    </Sheet>
  );
}
