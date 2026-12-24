"use client";

/**
 * Alişan's free calls: the next one large, the ones after it, the earlier ones
 * with how they went. What he does with a call opens as a sheet; the sheets live
 * here, because a call that was cancelled leaves its place in the list.
 */
import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ClipboardList, MoreHorizontal } from "lucide-react";
import DeskMenu, { MENU_ITEM } from "@/app/admin/desk-menu";
import { useToast } from "@/app/toast";
import LinkPulse from "@/components/client-home/link-pulse";
import { useNow } from "@/components/deck/use-now";
import { daysAway, firstNameOf, invitationUrl, mailUrl, sortCalls, type Call } from "@/lib/calls";
import { copyText } from "@/lib/copy-text";
import { bookingDateLabel, bookingTimeLabel } from "@/lib/fms";
import { fmsCopy } from "@/lib/fms-copy";
import type { Lang } from "@/lib/i18n";
import { answerCall, markInvited, type CallResult } from "./actions";
import CallSheets, { type CallSheet } from "./call-sheets";
import styles from "./calls.module.css";

/** So many earlier calls are shown at first. */
const EARLIER_SHOWN = 8;

export interface CallOnPage extends Call {
  /** The form with what they answered before the call. */
  prep: string | null;
  /** "Toronto, 9:00 AM", from the server: an older browser may not know a zone's newest rules yet. */
  where: string;
}

export default function Calls({ lang, calls, zone, loadedAt }: { lang: Lang; calls: CallOnPage[]; zone: string; loadedAt: number }) {
  const c = fmsCopy(lang).calls;
  const now = useNow(true, 30_000) || loadedAt;
  const { next, earlier } = sortCalls(calls, now);
  const [sheet, setSheet] = useState<{ kind: CallSheet; call: CallOnPage } | null>(null);
  const [all, setAll] = useState(false);

  // "#booking-…" from a form or the bell: also one that is folded away.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("booking-")) return;
    const frame = requestAnimationFrame(() => setAll(true));
    const later = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "center" }), 60);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, []);

  const [first, ...rest] = next;
  const open = (kind: CallSheet, call: CallOnPage) => setSheet({ kind, call });
  return (
    <div className="min-w-0">
      {first ? <NextCall key={first.id} lang={lang} call={first} zone={zone} now={now} onSheet={open} /> : <p className={styles.none}>{c.none}</p>}
      {rest.length > 0 && (
        <section aria-labelledby="twa-calls-then">
          <h2 id="twa-calls-then" className={styles.heading}>
            {c.then}
          </h2>
          <ul data-twa-calls-then>
            {rest.map((call) => (
              <Row key={call.id} lang={lang} call={call} zone={zone} now={now} onSheet={open} />
            ))}
          </ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-labelledby="twa-calls-earlier">
          <h2 id="twa-calls-earlier" className={styles.heading}>
            {c.earlier}
          </h2>
          <ul data-twa-calls-earlier>
            {(all ? earlier : earlier.slice(0, EARLIER_SHOWN)).map((call) => (
              <Row key={call.id} lang={lang} call={call} zone={zone} now={now} earlier onSheet={open} />
            ))}
          </ul>
          {!all && earlier.length > EARLIER_SHOWN && (
            <button type="button" onClick={() => setAll(true)} className={`${styles.quiet} mt-2`}>
              {c.showAll}
            </button>
          )}
        </section>
      )}
      {sheet && <CallSheets key={`${sheet.kind}-${sheet.call.id}`} lang={lang} kind={sheet.kind} call={sheet.call} zone={zone} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Runs one of the actions, says when it did not work, and gets the page anew. */
function useAct(lang: Lang) {
  const c = fmsCopy(lang).calls;
  const toast = useToast();
  const router = useRouter();
  const [busy, start] = useTransition();
  const run = (action: () => Promise<CallResult>, failed?: () => void) =>
    start(async () => {
      const result = await action().catch((): CallResult => ({ ok: false, reason: "error" }));
      if (!result.ok) {
        toast.error(result.reason === "taken" ? c.taken : c.error);
        failed?.();
      }
      router.refresh();
    });
  return { busy, run };
}

function Invite({ lang, call, large = false }: { lang: Lang; call: CallOnPage; large?: boolean }) {
  const c = fmsCopy(lang).calls;
  const { run } = useAct(lang);
  // Google Calendar opens in the tap itself; that it was sent is written down beside it.
  const [sent, setSent] = useState(false);
  if (sent && call.invited_at) setSent(false);
  if (call.invited_at || (sent && call.invited_at !== undefined))
    return (
      <p className={styles.sent} data-twa-sent>
        <Check aria-hidden strokeWidth={3} />
        {c.invited}
      </p>
    );
  return (
    <a
      href={invitationUrl(call)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        setSent(true);
        run(() => markInvited(call.id, true), () => setSent(false));
      }}
      className={large ? styles.main : styles.quiet}
      data-twa-invite
    >
      {c.invite}
      <span className="sr-only">{` ${c.newTab}`}</span>
    </a>
  );
}

function More({ lang, call, earlier = false, label, className, onSheet }: { lang: Lang; call: CallOnPage; earlier?: boolean; label: ReactNode; className: string; onSheet: (kind: CallSheet, call: CallOnPage) => void }) {
  const c = fmsCopy(lang).calls;
  const toast = useToast();
  const { run } = useAct(lang);
  const item = (text: string, onClick: () => void, mark?: string) => (
    <button type="button" onClick={onClick} className={MENU_ITEM} data-twa-item={mark}>
      {text}
    </button>
  );
  return (
    <DeskMenu name={c.moreFor.replace("{name}", call.full_name)} label={label} className={className} buttonProps={{ "data-twa-call-more": true, "aria-label": c.moreFor.replace("{name}", call.full_name) }}>
      <a href={mailUrl(call, "plain")} className={MENU_ITEM} data-twa-item="write">
        {c.write}
      </a>
      {item(c.copyEmail, async () => {
        if (await copyText(call.email)) toast(c.copied);
        else toast.error(c.error);
      }, "copy")}
      {!earlier && item(c.move, () => onSheet("move", call), "move")}
      {!earlier && item(c.cancel, () => onSheet("cancel", call), "cancel")}
      {!earlier && call.invited_at && item(c.notInvited, () => run(() => markInvited(call.id, false)), "not-sent")}
      {earlier && call.status !== "booked" && item(call.status === "cancelled" ? c.putBack : c.change, () => run(() => answerCall(call.id, "booked")), "again")}
      {item(c.note, () => onSheet("note", call), "note")}
      {earlier && call.prep && (
        <Link href={`/admin/requests/${call.prep}`} className={MENU_ITEM}>
          <LinkPulse>{fmsCopy(lang).prepAnswers}</LinkPulse>
        </Link>
      )}
    </DeskMenu>
  );
}

const Note = ({ text }: { text: string | null }) => (text ? <p className={styles.note}>{text}</p> : null);

function NextCall({ lang, call, zone, now, onSheet }: { lang: Lang; call: CallOnPage; zone: string; now: number; onSheet: (kind: CallSheet, call: CallOnPage) => void }) {
  const words = fmsCopy(lang);
  const c = words.calls;
  const away = daysAway(call.starts_at, now, zone);
  const day = Date.parse(call.starts_at) <= now ? c.now : away === 0 ? c.today : away === 1 ? c.tomorrow : bookingDateLabel(call.starts_at, zone, lang, "long").replace(/ (?=\d)|(?<=^\d+) /, "\u00a0");
  return (
    <section id={`booking-${call.id}`} aria-labelledby="twa-next-call" className={styles.next} data-twa-next-call>
      <p className={styles.eyebrow}>{c.next}</p>
      <h1 id="twa-next-call">
        {day}, {bookingTimeLabel(call.starts_at, zone, lang)}
      </h1>
      <p className={styles.who}>
        <b>{call.full_name}</b>
        <span>{call.where}</span>
      </p>
      <Note text={call.admin_note} />
      <div className={styles.acts}>
        <Invite lang={lang} call={call} large />
        {call.prep && (
          <Link href={`/admin/requests/${call.prep}`} className={styles.quiet} data-twa-prep>
            <LinkPulse className="flex items-center gap-2">
              <ClipboardList aria-hidden className="size-[18px]" />
              {words.prepAnswers}
            </LinkPulse>
          </Link>
        )}
        <More lang={lang} call={call} label={c.more} className={styles.quiet} onSheet={onSheet} />
      </div>
      {!call.invited_at && <p className={styles.hint}>{c.inviteHint.replace("{name}", firstNameOf(call))}</p>}
    </section>
  );
}

function Row({ lang, call, zone, now, earlier = false, onSheet }: { lang: Lang; call: CallOnPage; zone: string; now: number; earlier?: boolean; onSheet: (kind: CallSheet, call: CallOnPage) => void }) {
  const c = fmsCopy(lang).calls;
  const { busy, run } = useAct(lang);
  const year = new Date(call.starts_at).getUTCFullYear();
  const asks = earlier && call.status === "booked";
  const line = !earlier ? call.where : call.status === "completed" ? c.happened : call.status === "no_show" ? c.noShow : call.status === "cancelled" ? c.cancelled : c.how;
  return (
    <li id={`booking-${call.id}`} className={styles.row} aria-busy={busy || undefined} data-twa-call={call.status} data-twa-acts={!earlier || asks || undefined}>
      <p className={styles.date}>
        <b>
          {bookingDateLabel(call.starts_at, zone, lang)}
          {earlier && year !== new Date(now).getUTCFullYear() && ` ${year}`}
        </b>
        <span>{bookingTimeLabel(call.starts_at, zone, lang)}</span>
      </p>
      <div className={styles.who}>
        <b>{call.full_name}</b>
        <span>{line}</span>
        <Note text={call.admin_note} />
      </div>
      <div className={styles.rowActs}>
        {!earlier && <Invite lang={lang} call={call} />}
        {asks && (
          <>
            <button type="button" disabled={busy} onClick={() => run(() => answerCall(call.id, "completed"))} className={styles.quiet}>
              {c.happened}
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => answerCall(call.id, "no_show"))} className={styles.quiet}>
              {c.noShow}
            </button>
          </>
        )}
        <More lang={lang} call={call} earlier={earlier} label={<MoreHorizontal aria-hidden className="size-5" />} className={`${styles.quiet} ${styles.dots}`} onSheet={onSheet} />
      </div>
    </li>
  );
}
