"use client";

/**
 * Moving a call, cancelling it, a private note. After moving or cancelling the
 * other one does not know yet: the sheet stays with an email that is filled in.
 */
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ACCOUNT_INPUT } from "@/app/admin/account-fields";
import { useToast } from "@/app/toast";
import Sheet, { SHEET_BUTTON_MAIN, SHEET_BUTTON_QUIET } from "@/components/sheet";
import { firstNameOf, mailUrl, type Call } from "@/lib/calls";
import { bookingDays, bookingTimeLabel, bookingWhen, type FmsSlot } from "@/lib/fms";
import { fmsCopy } from "@/lib/fms-copy";
import type { Lang } from "@/lib/i18n";
import { cancelCall, freeTimes, moveCall, saveCallNote, type CallResult } from "./actions";
import styles from "./calls.module.css";

export type CallSheet = "move" | "cancel" | "note";

export default function CallSheets({ lang, kind, call, zone, onClose }: { lang: Lang; kind: CallSheet; call: Call; zone: string; onClose: () => void }) {
  const c = fmsCopy(lang).calls;
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  /** What has just happened to the call, for the email about it. */
  const [done, setDone] = useState<{ kind: "moved" | "cancelled"; call: Call } | null>(null);
  const name = firstNameOf(call);
  const say = (text: string) => text.replace("{name}", name);

  /** True when it worked; the page behind is asked for anew either way. */
  const run = (action: () => Promise<CallResult>, then: () => void) =>
    start(async () => {
      setError("");
      const result = await action().catch((): CallResult => ({ ok: false, reason: "error" }));
      if (result.ok) then();
      else setError(result.reason === "taken" ? c.taken : c.error);
      router.refresh();
    });

  if (done) {
    return (
      <Sheet title={say(c.unaware)} step="unaware" closeLabel={c.close} onClose={onClose}>
        <p className="text-base leading-relaxed text-muted-foreground">
          {done.kind === "moved" ? c.unawareMoved.replace("{when}", bookingWhen(done.call.starts_at, zone, lang, "long")) : c.unawareCancelled}
        </p>
        <div className="mt-4 grid gap-2.5">
          <a href={mailUrl(done.call, done.kind)} onClick={() => window.setTimeout(onClose, 300)} className={SHEET_BUTTON_MAIN} data-twa-tell>
            {c.write}
          </a>
          <button type="button" onClick={onClose} className={SHEET_BUTTON_QUIET}>
            {c.later}
          </button>
        </div>
      </Sheet>
    );
  }
  const problem = error && (
    <p role="alert" className="mt-3 rounded-xl bg-danger-tint px-3.5 py-2.5 text-[15px] text-danger">
      {error}
    </p>
  );
  if (kind === "cancel") {
    return (
      <Sheet title={say(c.cancelSure)} step="ask" closeLabel={c.close} onClose={onClose}>
        <p className="text-base leading-relaxed text-muted-foreground">{say(c.cancelBody)}</p>
        {problem}
        <div className="mt-4 grid gap-2.5">
          <button type="button" disabled={busy} onClick={() => run(() => cancelCall(call.id), () => setDone({ kind: "cancelled", call }))} className={`${SHEET_BUTTON_MAIN} disabled:opacity-60`} data-twa-cancel-yes>
            {c.cancelYes}
          </button>
          <button type="button" onClick={onClose} className={SHEET_BUTTON_QUIET}>
            {c.keep}
          </button>
        </div>
      </Sheet>
    );
  }
  if (kind === "note") return <NoteSheet lang={lang} call={call} onClose={onClose} />;
  return (
    <MoveSheet
      lang={lang}
      call={call}
      zone={zone}
      busy={busy}
      problem={problem}
      onMove={(slot, again) => run(async () => {
        const result = await moveCall(call.id, slot.startsAt);
        if (!result.ok) again();
        return result;
      }, () => setDone({ kind: "moved", call: { ...call, starts_at: slot.startsAt, duration_min: slot.durationMin } }))}
      onClose={onClose}
    />
  );
}

function MoveSheet({ lang, call, zone, busy, problem, onMove, onClose }: { lang: Lang; call: Call; zone: string; busy: boolean; problem: React.ReactNode; onMove: (slot: FmsSlot, again: () => void) => void; onClose: () => void }) {
  const c = fmsCopy(lang).calls;
  const [slots, setSlots] = useState<FmsSlot[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<FmsSlot | null>(null);
  /** Another number: his free times once more. */
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let on = true;
    freeTimes(call.id)
      .catch(() => null)
      .then((found) => {
        if (!on) return;
        setSlots(found ?? []);
        setFailed(found === null);
      });
    return () => {
      on = false;
    };
  }, [call.id, asked]);
  const days = bookingDays(slots ?? [], zone, lang);
  const day = days.find((d) => d.date === date) ?? days[0];
  const elsewhere = bookingTimeLabel(call.starts_at, zone, lang) !== bookingTimeLabel(call.starts_at, call.visitor_timezone, lang);
  return (
    <Sheet
      title={c.move}
      below={
        <p className="mt-0.5 text-[15px] text-muted-foreground">
          {call.full_name}, {bookingWhen(call.starts_at, zone, lang, "long")}
        </p>
      }
      closeLabel={c.close}
      onClose={onClose}
      foot={
        days.length > 0 && (
          <button
            type="button"
            disabled={!slot || busy}
            onClick={() =>
              slot &&
              onMove(slot, () => {
                setSlot(null);
                setAsked((n) => n + 1);
              })
            }
            className={`${SHEET_BUTTON_MAIN} disabled:opacity-50`}
            data-twa-move-yes
          >
            {slot ? c.moveTo.replace("{when}", bookingWhen(slot.startsAt, zone, lang)) : c.move}
          </button>
        )
      }
    >
      {slots === null ? (
        <p role="status" className="py-6 text-muted-foreground">
          {c.moveLoading}
        </p>
      ) : days.length === 0 ? (
        <p role="status" className="py-4 text-muted-foreground">
          {failed ? c.error : c.moveNone}
        </p>
      ) : (
        <>
          <div role="group" aria-label={c.days} className={styles.dayRow}>
            {days.map((d) => (
              <button key={d.date} type="button" aria-pressed={d === day} onClick={() => setDate(d.date)} data-twa-day={d.date}>
                <small>{d.weekday}</small> <b>{d.day}</b> <small>{d.month}</small>
              </button>
            ))}
          </div>
          <div className={styles.timeGrid}>
            {day.parts
              .flatMap((part) => part.slots)
              .map((one) => (
                <button key={one.startsAt} type="button" aria-pressed={one === slot} onClick={() => setSlot(one)} data-twa-time={one.startsAt}>
                  {bookingTimeLabel(one.startsAt, zone, lang)}
                  {elsewhere && <small>{c.there.replace("{time}", bookingTimeLabel(one.startsAt, call.visitor_timezone, lang))}</small>}
                </button>
              ))}
          </div>
          {problem}
        </>
      )}
    </Sheet>
  );
}

function NoteSheet({ lang, call, onClose }: { lang: Lang; call: Call; onClose: () => void }) {
  const c = fmsCopy(lang).calls;
  const toast = useToast();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [text, setText] = useState(call.admin_note ?? "");
  return (
    <Sheet title={c.note} below={<p className="mt-0.5 text-[15px] text-muted-foreground">{call.full_name}. {c.noteHint}</p>} closeLabel={c.close} onClose={onClose} keepOpen>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          start(async () => {
            const result = await saveCallNote(call.id, text).catch((): CallResult => ({ ok: false, reason: "error" }));
            if (!result.ok) return toast.error(c.error);
            toast(c.saved);
            router.refresh();
            onClose();
          });
        }}
      >
        <textarea aria-label={c.note} rows={5} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} className={`${ACCOUNT_INPUT} resize-y`} />
        <button type="submit" disabled={busy} className={`${SHEET_BUTTON_MAIN} mt-4 disabled:opacity-60`}>
          {busy ? c.saving : c.save}
        </button>
      </form>
    </Sheet>
  );
}
