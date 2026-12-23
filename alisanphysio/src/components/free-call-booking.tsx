"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { fmsCopy } from "@/lib/fms-copy";
import {
  bookingTimeLabel,
  bookingWhen,
  fmsCalendar,
  firstDays,
  googleCalendarUrl,
  type FmsConfirmation,
  type FmsSlot,
} from "@/lib/fms";
import { PREP_STORAGE_KEY, serializePrepDetails } from "@/lib/prep";
import { detectBrowserTimeZone, formatZonedDateTime, isValidTimeZone } from "@/lib/scheduling";
import { bookFms, getFmsSlots } from "@/app/(marketing)/fms/actions";
import PrepSheet from "@/components/prep-sheet";

const COACH_ZONE = "Europe/Istanbul";
/** The assessment in prep mode; the booking's details travel in sessionStorage, never in the URL. */
const PREP_HREF = "/assessment?prep=1";
const LIKELY_ZONES: [string, string][] = [
  ["Toronto", "America/Toronto"],
  ["Vancouver", "America/Vancouver"],
  ["Montreal", "America/Montreal"],
  ["Istanbul", "Europe/Istanbul"],
  ["London", "Europe/London"],
  ["New York", "America/New_York"],
];

/** "America/Toronto" → "Toronto", "America/Argentina/Buenos_Aires" → "Buenos Aires"; Istanbul as the language writes it. */
const zoneCity = (zone: string, lang: Lang) =>
  zone === COACH_ZONE ? fmsCopy(lang).istanbul : (zone.split("/").pop() ?? zone).replace(/_/g, " ");

/** A dot that stays at the end of its line: the city may move to the next one, the dot never starts it. */
const BEFORE_CITY = "\u00a0· ";

interface DayGroup {
  date: string;
  weekday: string;
  dayMonth: string;
  slots: FmsSlot[];
}

type Status = "loading" | "ready" | "error";

/**
 * The free 30-minute call, booked in place: time zone, days, a grid of
 * times (12-hour in English, 24-hour in Turkish), then name + email. One
 * component for the home page (#book) and the standalone /fms page, on the
 * same server actions (validation, honeypot, minimum fill time and slot
 * re-check all live there and in lib/fms). A successful booking opens the
 * prep sheet ("Help Alişan prepare?", components/prep-sheet.tsx).
 *
 * Markup: .twa-book > .twa-book__card (head + body) + an optional aside. The
 * home page's look (inline) is components/home/booking.module.css: days four to
 * a row, the first eight of them, the rest behind "More days".
 */
export default function FreeCallBooking({
  lang,
  variant = "inline",
  aside,
}: {
  lang: Lang;
  /** "page": /fms, with its own h1 and intro. "inline": inside the home page's plan section. */
  variant?: "page" | "inline";
  /** Rendered after the card (the home page's line about what follows the call). */
  aside?: ReactNode;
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
  const [allDays, setAllDays] = useState(variant === "page");
  const [selected, setSelected] = useState<FmsSlot | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<FmsConfirmation | null>(null);
  const [prepOpen, setPrepOpen] = useState(false);
  const started = useRef(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const daysRef = useRef<HTMLDivElement>(null);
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
  const { shown: shownDays, more: moreDays } = firstDays(days, allDays);

  useEffect(() => {
    // Picking a time moves straight to the name field (one tap less; on a phone the keyboard opens).
    if (selected && focusPicked.current) {
      focusPicked.current = false;
      nameRef.current?.focus();
    }
  }, [selected]);

  // The success heading takes focus once the prep sheet is not (or no longer) open.
  useEffect(() => {
    if (confirmation && !prepOpen) doneRef.current?.focus();
  }, [confirmation, prepOpen]);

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

  /** The button goes away, so the keyboard moves on to the first day it uncovered. */
  function showAllDays() {
    const next = shownDays.length;
    setAllDays(true);
    requestAnimationFrame(() => daysRef.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus({ preventScroll: true }));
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
        setPrepOpen(true);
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

  /** Before "Answer now" navigates: the booking's details for the assessment's prefill. */
  function storePrep() {
    if (!confirmation) return;
    try {
      sessionStorage.setItem(
        PREP_STORAGE_KEY,
        serializePrepDetails({
          name: name.trim(),
          email: email.trim(),
          startsAt: confirmation.starts_at,
          timezone: confirmation.visitor_timezone,
        }),
      );
    } catch {
      // Storage blocked (private mode, quota): the assessment simply starts empty.
    }
  }

  const Title = variant === "page" ? "h1" : "h3";
  const asideBlock = aside ? <div className="twa-book__aside">{aside}</div> : null;

  if (confirmation) {
    const doneWhen = bookingWhen(confirmation.starts_at, confirmation.visitor_timezone, lang);
    return (
      <div className={`twa-book twa-book--${variant}`} aria-live="polite">
        <div className="twa-book__card">
          <div className="twa-book__head">
            <Title ref={doneRef} tabIndex={-1} className="twa-book__title">
              {c.booked}
            </Title>
            <p className="twa-book__done-when">
              {doneWhen}
              <span>{BEFORE_CITY}{zoneCity(confirmation.visitor_timezone, lang)}</span>
            </p>
            <p className="twa-book__note">{c.whatNext}</p>
          </div>
          <div className="twa-book__body">
            <div className="twa-book__calendar">
              <a
                href={googleCalendarUrl(confirmation, lang)}
                target="_blank"
                rel="noopener noreferrer"
                className="twa-button twa-button--secondary"
              >
                {c.googleCalendar}
                <span className="sr-only">{` ${c.newTab}`}</span>
              </a>
              <button type="button" onClick={download} className="twa-book__link">
                {c.otherCalendar}
              </button>
            </div>
            <Link href={PREP_HREF} onClick={storePrep} className="twa-book__link twa-book__prep-link">
              {c.prepAgain}
            </Link>
          </div>
        </div>
        {asideBlock}
        {prepOpen && (
          <PrepSheet
            booked={c.prep.booked.replace("{when}", doneWhen)}
            title={c.prep.title}
            body={c.prep.body}
            answer={c.prep.answer}
            later={c.prep.later}
            href={PREP_HREF}
            onAnswer={storePrep}
            onClose={() => setPrepOpen(false)}
          />
        )}
      </div>
    );
  }

  const zoneSelectId = `${uid}-zone`;
  const daysLabelId = `${uid}-days`;
  const timesLabelId = `${uid}-times`;
  // The free call's length, before a time is picked (every slot has the same length).
  const callMinutes = slots[0]?.durationMin ?? 30;
  // While the times load: two rows of each, and on the home page exactly the
  // room of the real ones, so nothing below moves when they arrive.
  const placeholders = [...Array(variant === "inline" ? 8 : 6).keys()];

  return (
    <div className={`twa-book twa-book--${variant}`} aria-busy={status === "loading" || pending}>
      <div className="twa-book__card">
        <div className="twa-book__head">
          <Title className="twa-book__title">{c.title}</Title>
          {variant === "page" && <p className="twa-book__intro">{c.intro}</p>}
          <p className="twa-book__zone">
            {variant === "inline" && `${c.meta.replace("{min}", String(callMinutes))} `}
            {c.zone} <strong>{zoneCity(zone, lang)}</strong>
            {variant === "inline" ? " " : " · "}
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

        <div className="twa-book__body">
          {error && (
            <p role="alert" className="twa-book__error">
              {error}
            </p>
          )}

          {status === "loading" && (
            <div className="twa-book__skeleton">
              <p role="status" className="twa-book__status">{c.loading}</p>
              <div aria-hidden className="twa-book__days">
                {placeholders.map((n) => <span key={n} className="twa-book__day is-placeholder" />)}
              </div>
              {variant === "inline" && (
                <>
                  <span aria-hidden className="twa-book__link twa-book__more">{c.moreDays}</span>
                  <p aria-hidden className="twa-book__label twa-book__label--choose">{c.times}</p>
                </>
              )}
              <div aria-hidden className="twa-book__times">
                {placeholders.map((n) => <span key={n} className="twa-book__time is-placeholder" />)}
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
              <p id={daysLabelId} className="twa-book__label twa-book__label--choose">{c.days}</p>
              <div ref={daysRef} role="group" aria-labelledby={daysLabelId} className="twa-book__days">
                {shownDays.map((d) => (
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
              {moreDays && (
                <button type="button" onClick={showAllDays} className="twa-book__link twa-book__more">
                  {c.moreDays}
                </button>
              )}
              <p id={timesLabelId} className="twa-book__label twa-book__label--choose">{c.times}</p>
              <div ref={timesRef} role="group" aria-labelledby={timesLabelId} className="twa-book__times">
                {activeDay.slots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    onClick={() => pickTime(slot)}
                    className="twa-book__time"
                  >
                    {bookingTimeLabel(slot.startsAt, zone, lang)}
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
                    {bookingWhen(selected.startsAt, zone, lang)}
                    <span>{BEFORE_CITY}{zoneCity(zone, lang)}</span>
                  </p>
                  <p className="twa-book__note">{c.length.replace("{min}", String(selected.durationMin))}</p>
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
                <span>
                  {c.consent}{" "}
                  {/* A new tab, so the picked time and typed details stay here. */}
                  <a href="/privacy" target="_blank" rel="noopener" className="twa-book__privacy">
                    {c.privacy}
                    <span className="sr-only">{` ${c.newTab}`}</span>
                  </a>
                </span>
              </label>
              <button type="submit" disabled={pending} className="twa-button twa-button--primary twa-book__submit">
                {pending ? c.confirming : c.confirm}
              </button>
            </form>
          )}
        </div>
      </div>
      {asideBlock}
    </div>
  );
}
