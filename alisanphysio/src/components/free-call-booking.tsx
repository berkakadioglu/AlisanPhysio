"use client";

/**
 * The free 30-minute call, booked in place, one question at a time: where the
 * visitor is, a day and time in their own zone, their name and email. One
 * component for the home page (#book) and the standalone /fms page, on the same
 * server actions (validation, honeypot, minimum fill time and the check whether
 * a time is still free live there and in lib/fms). A successful booking opens
 * the prep sheet ("Help Alişan prepare?", components/prep-sheet.tsx).
 *
 * Going back keeps what was typed. After every step its question gets the focus
 * and the box stands under the header, however far the page was scrolled.
 */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { fmsCopy } from "@/lib/fms-copy";
import { bookingDays, bookingTimeLabel, bookingWhen, fmsCalendar, googleCalendarUrl, type FmsConfirmation, type FmsSlot } from "@/lib/fms";
import { devicePlace, firstPlaces, otherPlaces, placeName, type Place } from "@/lib/booking-places";
import { PREP_STORAGE_KEY, serializePrepDetails } from "@/lib/prep";
import { detectBrowserTimeZone, isValidTimeZone } from "@/lib/scheduling";
import { bookFms, getFmsSlots } from "@/app/(marketing)/fms/actions";
import { useNow } from "@/components/deck/use-now";
import PrepSheet from "@/components/prep-sheet";
import styles from "./free-call-booking.module.css";

/** The assessment in prep mode; the booking's details travel in sessionStorage, never in the URL. */
const PREP_HREF = "/assessment?prep=1";
/** The free call's length until the open times are there (every slot has the same). */
const CALL_MIN = 30;
/** Open times older than this are asked for again when somebody comes to choose one. */
const STALE_MS = 5 * 60_000;
/** Shown while the times load. */
const PLACEHOLDERS = [...Array(6).keys()];

type Step = "where" | "when" | "who";

export default function FreeCallBooking({
  lang,
  variant = "inline",
  aside,
}: {
  lang: Lang;
  /** "page": /fms, where the box's title is the page's own. "inline": inside the home page's plan section. */
  variant?: "page" | "inline";
  /** Rendered after the box (the home page's line about what follows the call). */
  aside?: ReactNode;
}) {
  const c = fmsCopy(lang).book;
  const uid = useId();
  const [step, setStep] = useState<Step>("where");
  const [place, setPlace] = useState<Place | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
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
  const [prepOpen, setPrepOpen] = useState(false);
  const started = useRef(0);
  const loadedAt = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  /** Set by a tap that leads to another step: only then is the question given the focus. */
  const moved = useRef(false);

  async function load() {
    setStatus("loading");
    try {
      const result = await getFmsSlots();
      if (!result.ok) throw new Error("slots");
      setSlots(result.slots);
      setEnabled(result.enabled);
      loadedAt.current = Date.now();
      setStatus("ready");
    } catch {
      setSlots([]);
      setStatus("error");
    }
  }

  useEffect(() => {
    started.current = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the open times are asked for once the page is there
    void load();
  }, []);

  // Another question: it is read out, and the box stands where the last one stood.
  useEffect(() => {
    if (!moved.current || prepOpen) return;
    moved.current = false;
    questionRef.current?.focus({ preventScroll: true });
    const box = boxRef.current;
    if (!box) return;
    const margin = parseFloat(getComputedStyle(box).scrollMarginTop) || 0;
    if (box.getBoundingClientRect().top < margin) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      box.scrollIntoView({ block: "start", behavior: still ? "instant" : "smooth" });
    }
  }, [step, confirmation, prepOpen]);

  function move(next: Step) {
    moved.current = true;
    setError("");
    setStep(next);
    if (next === "when" && status !== "loading" && Date.now() - loadedAt.current > STALE_MS) void load();
  }

  function choosePlace(next: Place) {
    setPlace(next);
    setSelected(null);
    move("when");
  }

  const zone = place?.zone ?? null;
  const days = useMemo(() => (zone ? bookingDays(slots, zone, lang) : []), [slots, zone, lang]);
  // The first open day is chosen; a day that is gone (another place, fresh times) falls back to it.
  const activeDay = days.find((d) => d.date === day) ?? days[0] ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !selected || !place) return;
    setPending(true);
    setError("");
    try {
      const result = await bookFms({
        full_name: name,
        email,
        consent,
        website,
        started_at: started.current,
        visitor_timezone: place.zone,
        starts_at: selected.startsAt,
      });
      if (result.ok) {
        moved.current = true;
        setConfirmation(result.booking);
        setPrepOpen(true);
      } else if (result.taken) {
        // Somebody else has it: the days again, with fresh times and the reason.
        setSelected(null);
        move("when");
        setError(result.error);
        await load();
      } else setError(result.error);
    } catch {
      setError(c.error);
    } finally {
      setPending(false);
    }
  }

  function download() {
    if (!confirmation) return;
    const url = URL.createObjectURL(new Blob([fmsCalendar(confirmation, lang)], { type: "text/calendar;charset=utf-8" }));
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
        serializePrepDetails({ name: name.trim(), email: email.trim(), startsAt: confirmation.starts_at, timezone: confirmation.visitor_timezone }),
      );
    } catch {
      // Storage blocked (private mode, quota): the assessment simply starts empty.
    }
  }

  const [Title, Question] = variant === "page" ? (["h1", "h2"] as const) : (["h3", "h4"] as const);
  const now = useNow(!confirmation, 20_000);
  const minutes = slots[0]?.durationMin ?? CALL_MIN;
  const nothing = status === "ready" && slots.length === 0;
  const question = (text: string) => (
    <Question ref={questionRef} tabIndex={-1} className={styles.question} data-twa-question>
      {text}
    </Question>
  );
  const problem = error && (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );
  const chosenPlace = place && (
    <Chosen onChange={() => move("where")} change={c.change} label={c.changePlace}>
      <b>{place.name}</b>
      {step === "when" && <small>{[c.timesIn.replace("{city}", place.name), now > 0 && c.now.replace("{time}", bookingTimeLabel(now, place.zone, lang))].filter(Boolean).join(" · ")}</small>}
    </Chosen>
  );

  return (
    <div ref={boxRef} className={styles.box} data-twa-booking={confirmation ? "done" : step} data-twa-page={variant === "page" || undefined} aria-busy={pending || undefined}>
      <Title className={styles.title}>{c.title}</Title>
      <p className={styles.sub}>{variant === "page" ? c.intro : c.sub.replace("{min}", String(minutes))}</p>

      {confirmation ? (
        <div className={styles.step} data-twa-booked>
          <span aria-hidden className={styles.done}>
            <Check strokeWidth={3} />
          </span>
          {question(c.booked)}
          <p className={styles.when}>
            {bookingWhen(confirmation.starts_at, confirmation.visitor_timezone, lang, "long")}
            <span>{place?.name ?? placeName(confirmation.visitor_timezone, lang)}</span>
          </p>
          <p className={styles.note}>{c.whatNext}</p>
          <a href={googleCalendarUrl(confirmation, lang)} target="_blank" rel="noopener noreferrer" className={styles.main}>
            {c.googleCalendar}
            <span className="sr-only">{` ${c.newTab}`}</span>
          </a>
          <button type="button" onClick={download} className={styles.quiet}>
            {c.otherCalendar}
          </button>
          <Link href={PREP_HREF} onClick={storePrep} className={styles.quiet}>
            {c.prepAgain}
          </Link>
        </div>
      ) : nothing ? (
        // Nothing to ask while no time is open.
        <p role="status" className={styles.nothing}>
          {enabled ? c.empty : c.disabled}
        </p>
      ) : step === "where" || !place ? (
        <div className={styles.step} key="where">
          {question(c.where)}
          <Places lang={lang} now={now} chosen={place} onChoose={choosePlace} selectId={`${uid}-zone`} />
        </div>
      ) : step === "when" || !selected ? (
        <div className={styles.step} key="when">
          {chosenPlace}
          {question(c.choose)}
          {problem}
          {status === "error" ? (
            <div className={styles.again}>
              {!error && <p>{c.error}</p>}
              <button type="button" onClick={() => void load()} className={styles.time}>
                {c.retry}
              </button>
            </div>
          ) : status === "loading" ? (
            <>
              <p role="status" className="sr-only">
                {c.loading}
              </p>
              <div aria-hidden className={styles.days}>
                {PLACEHOLDERS.map((n) => (
                  <span key={n} className={styles.day} data-twa-waits />
                ))}
              </div>
              <div aria-hidden className={styles.times}>
                {PLACEHOLDERS.map((n) => (
                  <span key={n} className={styles.time} data-twa-waits />
                ))}
              </div>
            </>
          ) : (
            activeDay && (
              <>
                <div role="group" aria-label={c.days} className={styles.days}>
                  {days.map((d) => (
                    <button key={d.date} type="button" aria-pressed={d === activeDay} onClick={() => setDay(d.date)} className={styles.day} data-twa-day={d.date}>
                      <small>{d.weekday}</small> <b>{d.day}</b> <small>{d.month}</small>
                    </button>
                  ))}
                </div>
                {activeDay.parts.map(({ part, slots: open }) => (
                  <div key={part} role="group" aria-labelledby={`${uid}-${part}`}>
                    <p id={`${uid}-${part}`} className={styles.part}>
                      {c[part]}
                    </p>
                    <div className={styles.times}>
                      {open.map((slot) => (
                        <button
                          key={slot.startsAt}
                          type="button"
                          onClick={() => {
                            setSelected(slot);
                            move("who");
                          }}
                          className={styles.time}
                          data-twa-time={slot.startsAt}
                        >
                          {bookingTimeLabel(slot.startsAt, place.zone, lang)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )
          )}
        </div>
      ) : (
        <div className={styles.step} key="who">
          {chosenPlace}
          <Chosen onChange={() => move("when")} change={c.change} label={c.changeTime}>
            <b>{bookingWhen(selected.startsAt, place.zone, lang, "long")}</b>
          </Chosen>
          {question(c.who)}
          <form onSubmit={submit} className={styles.form}>
            <label>
              {c.name}
              <input required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              {c.email}
              <input required type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <div className={styles.trap} aria-hidden="true">
              <label>
                {c.website}
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>
            <label className={styles.consent}>
              <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                {c.consent}{" "}
                {/* A new tab, so the chosen time and what was typed stay here. */}
                <a href="/privacy" target="_blank" rel="noopener">
                  {c.privacy}
                  <span className="sr-only">{` ${c.newTab}`}</span>
                </a>
              </span>
            </label>
            {problem}
            <button type="submit" disabled={pending} className={styles.main} data-twa-confirm>
              {pending ? c.confirming : c.confirm}
            </button>
            <p className={styles.free}>{c.free}</p>
          </form>
        </div>
      )}
      {aside}
      {confirmation && prepOpen && (
        <PrepSheet
          booked={c.prep.booked.replace("{when}", bookingWhen(confirmation.starts_at, confirmation.visitor_timezone, lang))}
          title={c.prep.title}
          body={c.prep.body}
          answer={c.prep.answer}
          later={c.prep.later}
          href={PREP_HREF}
          onAnswer={storePrep}
          onClose={() => {
            moved.current = true;
            setPrepOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** An answer that was given, and the way back to it. */
function Chosen({ children, change, label, onChange }: { children: ReactNode; change: string; label: string; onChange: () => void }) {
  return (
    <div className={styles.chosen}>
      <p>{children}</p>
      <button type="button" onClick={onChange} aria-label={label}>
        {change}
      </button>
    </div>
  );
}

function Places({ lang, now, chosen, onChoose, selectId }: { lang: Lang; now: number; chosen: Place | null; onChoose: (place: Place) => void; selectId: string }) {
  const c = fmsCopy(lang).book;
  const first = firstPlaces(lang);
  // Somebody who comes back from another city finds it open.
  const [more, setMore] = useState(chosen !== null && !first.some((p) => p.zone === chosen.zone));
  const [zone, setZone] = useState("");
  const moreRef = useRef<HTMLDivElement>(null);
  const time = (p: Place) => (now > 0 ? bookingTimeLabel(now, p.zone, lang) : "\u00a0");
  // The device's zone and the list of all zones exist in the browser only: this is opened with a tap.
  const device = more ? devicePlace(detectBrowserTimeZone(), lang) : null;
  const zones = useMemo(() => {
    if (!more) return [];
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [];
    }
  }, [more]);
  return (
    <>
      <div className={styles.cities}>
        {first.map((p) => (
          <button key={p.zone} type="button" onClick={() => onChoose(p)} data-twa-place={p.zone}>
            <b>{p.name}</b>
            <span>{now > 0 ? c.now.replace("{time}", time(p)) : "\u00a0"}</span>
          </button>
        ))}
      </div>
      {!more ? (
        <button
          type="button"
          onClick={() => {
            setMore(true);
            requestAnimationFrame(() => moreRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }));
          }}
          className={styles.quiet}
          data-twa-elsewhere
        >
          {c.elsewhere}
        </button>
      ) : (
        <div ref={moreRef} className={styles.more}>
          {device && (
            <button type="button" onClick={() => onChoose(device)} className={styles.device} data-twa-place={device.zone} data-twa-device>
              <span>
                <b>{device.name}</b>
                <small>{c.device}</small>
              </span>
              <span>{time(device)}</span>
            </button>
          )}
          <div className={styles.others}>
            {otherPlaces(lang).map((p) => (
              <button key={p.name} type="button" onClick={() => onChoose(p)} data-twa-place={p.zone}>
                <b>{p.name}</b>
                <span>{time(p)}</span>
              </button>
            ))}
          </div>
          {zones.length > 0 && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (isValidTimeZone(zone)) onChoose({ zone, name: placeName(zone, lang) });
              }}
              className={styles.zones}
            >
              <label htmlFor={selectId}>{c.allZones}</label>
              <div>
                <select id={selectId} value={zone} required onChange={(event) => setZone(event.target.value)}>
                  <option value="" disabled>
                    {c.pickZone}
                  </option>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
                <button type="submit" className={styles.time} disabled={!zone}>
                  {c.showTimes}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </>
  );
}
