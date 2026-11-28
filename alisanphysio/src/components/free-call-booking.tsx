"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import type { Lang } from "@/lib/i18n";
import { fmsCopy } from "@/lib/fms-copy";
import { fmsCalendar, type FmsConfirmation, type FmsSlot } from "@/lib/fms";
import { detectBrowserTimeZone, formatZonedDateTime, isValidTimeZone } from "@/lib/scheduling";
import { bookFms, getFmsSlots } from "@/app/(marketing)/fms/actions";

const COACH_ZONE = "Europe/Istanbul";
const LIKELY_ZONES: [string, string][] = [
  ["Toronto", "America/Toronto"],
  ["Vancouver", "America/Vancouver"],
  ["Montreal", "America/Montreal"],
  ["Istanbul", "Europe/Istanbul"],
  ["London", "Europe/London"],
  ["New York", "America/New_York"],
];

/** "America/Toronto" → "Toronto", "America/Argentina/Buenos_Aires" → "Buenos Aires". */
const zoneCity = (zone: string) => (zone.split("/").pop() ?? zone).replace(/_/g, " ");

interface DayGroup {
  date: string;
  weekday: string;
  dayMonth: string;
  slots: FmsSlot[];
}

type Status = "loading" | "ready" | "error";

/**
 * The free 30-minute call, booked in place: time zone, day chips, a grid of
 * times, then name + email. One component for the home page (#book) and the
 * standalone /fms page, on the same server actions (validation, honeypot,
 * minimum fill time and slot re-check all live there and in lib/fms).
 */
export default function FreeCallBooking({
  lang,
  variant = "inline",
}: {
  lang: Lang;
  /** "page": /fms, with its own h1 and intro. "inline": inside the home page's plans band. */
  variant?: "page" | "inline";
}) {
  const c = fmsCopy(lang).book;
  const uid = useId();
  const [zone, setZone] = useState(COACH_ZONE);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [zones, setZones] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [enabled, setEnabled] = useState(true);
  const [slots, setSlots] = useState<FmsSlot[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<FmsSlot | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<FmsConfirmation | null>(null);
  const started = useRef(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const timesRef = useRef<HTMLDivElement>(null);
  const focusPicked = useRef(false);

  async function load() {
    setStatus("loading");
    try {
      const result = await getFmsSlots();
      if (!result.ok) throw new Error("slots");
      setSlots(result.slots);
      setEnabled(result.enabled);
      setStatus("ready");
    } catch {
      setSlots([]);
      setStatus("error");
    }
  }

  useEffect(() => {
    started.current = Date.now();
    // The visitor's zone exists only in the browser, so it is read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZone(detectBrowserTimeZone() || COACH_ZONE);
    void load();
  }, []);

  const days = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: zone });
    const dayMonth = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: zone });
    const map = new Map<string, DayGroup>();
    for (const slot of slots) {
      const local = formatZonedDateTime(slot.startsAt, zone, lang);
      const group = map.get(local.date) ?? {
        date: local.date,
        weekday: weekday.format(new Date(slot.startsAt)),
        dayMonth: dayMonth.format(new Date(slot.startsAt)),
        slots: [],
      };
      group.slots.push(slot);
      map.set(local.date, group);
    }
    return [...map.values()];
  }, [slots, zone, lang]);

  // The first open day is preselected; a day that vanished (new zone, refresh) falls back to it.
  const activeDay = days.find((d) => d.date === day) ?? days[0] ?? null;

  useEffect(() => {
    // Picking a time moves straight to the name field (one tap less; on a phone the keyboard opens).
    if (selected && focusPicked.current) {
      focusPicked.current = false;
      nameRef.current?.focus();
    }
  }, [selected]);

  useEffect(() => {
    if (confirmation) doneRef.current?.focus();
  }, [confirmation]);

  function openZone() {
    setZoneOpen((open) => !open);
    if (zones.length === 0) {
      try {
        setZones(Intl.supportedValuesOf("timeZone"));
      } catch {
        setZones([]);
      }
    }
  }

  function pickTime(slot: FmsSlot) {
    setError("");
    focusPicked.current = true;
    setSelected(slot);
  }

  function changeTime() {
    setSelected(null);
    requestAnimationFrame(() => timesRef.current?.querySelector<HTMLButtonElement>("button")?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !selected) return;
    setPending(true);
    setError("");
    try {
      const result = await bookFms({
        full_name: name,
        email,
        consent,
        website,
        started_at: started.current,
        visitor_timezone: zone,
        starts_at: selected.startsAt,
      });
      if (result.ok) {
        setConfirmation(result.booking);
      } else {
        setError(result.error);
        if (result.taken) {
          setSelected(null);
          await load();
        }
      }
    } catch {
      setError(c.error);
    } finally {
      setPending(false);
    }
  }

  function download() {
    if (!confirmation) return;
    const url = URL.createObjectURL(
      new Blob([fmsCalendar(confirmation, lang)], { type: "text/calendar;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `train-with-alisan-call-${confirmation.id}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const Title = variant === "page" ? "h1" : "h3";
  const when = (slot: { startsAt: string } | { starts_at: string }, timeZone: string) =>
    formatZonedDateTime("startsAt" in slot ? slot.startsAt : slot.starts_at, timeZone, lang);

  if (confirmation) {
    const local = when(confirmation, confirmation.visitor_timezone);
    return (
      <div className={`twa-book twa-book--${variant}`} aria-live="polite">
        <Title ref={doneRef} tabIndex={-1} className="twa-book__title">
          {c.booked}
        </Title>
        <p className="twa-book__done-when">
          {local.label}
          <span> · {zoneCity(confirmation.visitor_timezone)}</span>
        </p>
        <p className="twa-book__note">{c.whatNext}</p>
        <button type="button" onClick={download} className="twa-button twa-button--secondary twa-book__calendar">
          {c.calendar}
        </button>
      </div>
    );
  }

  const zoneSelectId = `${uid}-zone`;
  const daysLabelId = `${uid}-days`;
  const timesLabelId = `${uid}-times`;
  const coachTime = selected && zone !== COACH_ZONE ? when(selected, COACH_ZONE) : null;

  return (
    <div className={`twa-book twa-book--${variant}`} aria-busy={status === "loading" || pending}>
      <div className="twa-book__head">
        <Title className="twa-book__title">{c.title}</Title>
        {variant === "page" && <p className="twa-book__intro">{c.intro}</p>}
        <p className="twa-book__zone">
          {c.zone} <strong>{zoneCity(zone)}</strong>
          {" · "}
          <button type="button" className="twa-book__link" aria-expanded={zoneOpen} aria-controls={zoneSelectId} onClick={openZone}>
            {c.change}
          </button>
        </p>
        {zoneOpen && (
          <label className="twa-book__field twa-book__zone-select">
            <span>{c.zoneLabel}</span>
            <select
              id={zoneSelectId}
              value={zone}
              onChange={(event) => {
                if (!isValidTimeZone(event.target.value)) return;
                setZone(event.target.value);
                setSelected(null);
              }}
            >
              <optgroup label={c.likely}>
                {LIKELY_ZONES.map(([label, value]) => (
                  <option key={value} value={value}>{`${label} · ${value}`}</option>
                ))}
              </optgroup>
              <optgroup label={c.allZones}>
                {[...new Set([zone, ...zones])].sort().map((z) => (
                  <option key={z} value={z}>{z}</option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
      </div>

      {error && (
        <p role="alert" className="twa-book__error">
          {error}
        </p>
      )}

      {status === "loading" && (
        <div className="twa-book__skeleton">
          <p role="status" className="twa-book__status">{c.loading}</p>
          <div aria-hidden className="twa-book__days">
            {[0, 1, 2, 3].map((n) => <span key={n} className="twa-book__day is-placeholder" />)}
          </div>
          <div aria-hidden className="twa-book__times">
            {[0, 1, 2, 3, 4, 5].map((n) => <span key={n} className="twa-book__time is-placeholder" />)}
          </div>
        </div>
      )}

      {status === "error" && (
        <div className="twa-book__status-row">
          <p className="twa-book__status">{c.error}</p>
          <button type="button" onClick={() => void load()} className="twa-button twa-button--secondary">
            {c.retry}
          </button>
        </div>
      )}

      {status === "ready" && days.length === 0 && (
        <p className="twa-book__status">{enabled ? c.empty : c.disabled}</p>
      )}

      {status === "ready" && activeDay && !selected && (
        <>
          <p id={daysLabelId} className="twa-book__label">{c.days}</p>
          <div role="group" aria-labelledby={daysLabelId} className="twa-book__days">
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                aria-pressed={d.date === activeDay.date}
                onClick={() => setDay(d.date)}
                className="twa-book__day"
              >
                <span>{d.weekday}</span>
                <strong>{d.dayMonth}</strong>
              </button>
            ))}
          </div>
          <p id={timesLabelId} className="twa-book__label">{c.times}</p>
          <div ref={timesRef} role="group" aria-labelledby={timesLabelId} className="twa-book__times">
            {activeDay.slots.map((slot) => (
              <button
                key={slot.startsAt}
                type="button"
                onClick={() => pickTime(slot)}
                className="twa-book__time"
              >
                {when(slot, zone).timeLabel}
              </button>
            ))}
          </div>
        </>
      )}

      {selected && (
        <form onSubmit={submit} className="twa-book__form">
          <div className="twa-book__picked">
            <div>
              <p className="twa-book__label">{c.selected}</p>
              <p className="twa-book__picked-when">
                {when(selected, zone).label}
                <span> · {zoneCity(zone)}</span>
              </p>
              <p className="twa-book__note">
                {c.length.replace("{min}", String(selected.durationMin))}
                {coachTime && ` · ${c.alisanTime}: ${coachTime.timeLabel}`}
              </p>
            </div>
            <button type="button" onClick={changeTime} className="twa-book__link">
              {c.changeTime}
            </button>
          </div>
          <label className="twa-book__field">
            <span>{c.name}</span>
            <input ref={nameRef} required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="twa-book__field">
            <span>{c.email}</span>
            <input required type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div className="twa-book__hp" aria-hidden="true">
            <label>
              {c.website}
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
          </div>
          <label className="twa-book__consent">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{c.consent}</span>
          </label>
          <button type="submit" disabled={pending} className="twa-button twa-button--primary twa-book__submit">
            {pending ? c.confirming : c.confirm}
          </button>
        </form>
      )}
    </div>
  );
}
