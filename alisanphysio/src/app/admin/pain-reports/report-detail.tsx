"use client";

/** One report: what the client felt and wrote, the exercise in their program, and the answer. */
import { useEffect, useId, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useToast } from "@/app/toast";
import Still from "@/components/deck/still";
import { t, type Lang } from "@/lib/i18n";
import type { Adjustment } from "@/lib/adjustments";
import type { DeskClient, DeskReport } from "@/lib/pain-desk-data";
import { adjustmentOf } from "@/lib/pain-desk";
import { adjustmentText } from "@/lib/program-home";
import type { ViewExercise } from "@/lib/programme-view";
import {
  answerReport,
  changeExercise,
  markReportSeen,
  putBackExercise,
  saveAdjustmentMessage,
  skipExercise,
  type DeskResult,
} from "./actions";
import { DESK_BUTTON, DESK_HEADING, DESK_MAIN, DESK_QUIET } from "../desk-styles";
import LibraryPick from "./library-pick";

export interface ReportView {
  report: DeskReport;
  client: DeskClient;
  when: string;
  fineWhen: string | null;
  /** The exercise in the program the client trains with; null = it is not there. */
  place: { programId: string; shown: ViewExercise; active: Adjustment[] } | null;
}

const HEADING = `mb-2.5 mt-7 ${DESK_HEADING}`;
const BUBBLE = "w-fit max-w-full whitespace-pre-line rounded-[18px] px-4 py-2.5 text-[16.5px] leading-snug text-foreground [overflow-wrap:anywhere]";
const FIELD =
  "block w-full rounded-[15px] bg-pill px-4 py-3 text-[16.5px] leading-snug text-foreground outline-none focus-visible:outline-2 focus-visible:outline-brand";
const TEXT_MAX = 2000;

export default function ReportDetail({ lang, view, chosen }: { lang: Lang; view: ReportView; chosen: boolean }) {
  const { report, client, place } = view;
  const toast = useToast();
  const [busy, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const name = client.firstName;

  // Seen when it really stands on the screen: on a phone the list is alone.
  const unseen = report.seenAt === null;
  useEffect(() => {
    if (!chosen && !matchMedia("(min-width: 768px)").matches) return;
    // The one shown without a choice stays the one shown, also when a newer one comes in meanwhile.
    if (!chosen) {
      const address = new URL(window.location.href);
      address.searchParams.set("report", report.id);
      window.history.replaceState(null, "", address);
    }
    if (unseen) void markReportSeen(report.id).catch(() => {});
  }, [unseen, chosen, report.id]);

  const run = (action: () => Promise<DeskResult>, after?: () => void) =>
    start(async () => {
      const result = await action().catch(() => ({ ok: false }));
      if (result.ok) after?.();
      else toast.error(t(lang, "reports.failed"));
    });

  const adjustment = place && adjustmentOf(report, place.active);
  const target = place && { programId: place.programId, key: report.key, name: report.name, reportId: report.id };

  return (
    <article data-twa-report={report.id} aria-busy={busy || undefined}>
      <h2 className="font-display text-[28px] font-extrabold leading-[1.12] tracking-[-0.015em] text-foreground [overflow-wrap:anywhere]">
        {t(lang, "pain.line", { name: report.name, level: t(lang, `pain.${report.level}.low`) })}
      </h2>
      <p className="mt-1.5 text-[16.5px] text-foreground">
        <Link href={`/admin/clients/${client.id}`} className="-my-3 inline-flex min-h-11 items-center font-semibold underline decoration-border underline-offset-4">
          {client.name}
        </Link>
        , {view.when}.{report.choice && ` ${t(lang, report.choice === "slower" ? "reports.slower" : "reports.skippedRest")}`}
      </p>
      <p className="mt-0.5 text-[15px] text-muted-foreground">
        {report.dayTitle}
        {view.fineWhen && `. ${t(lang, "reports.fineOn", { when: view.fineWhen })}`}
      </p>

      {report.words && (
        <>
          <h3 className={HEADING}>{t(lang, "reports.words", { name })}</h3>
          <p className={`${BUBBLE} bg-[var(--bubble)]`} data-twa-words>
            {report.words}
          </p>
        </>
      )}

      {picking && target ? (
        <>
          <h3 className={HEADING}>{t(lang, "reports.changeTo")}</h3>
          <LibraryPick
            lang={lang}
            without={report}
            busy={busy}
            onPick={(libraryId) => run(() => changeExercise({ ...target, libraryId }), () => setPicking(false))}
            onCancel={() => setPicking(false)}
          />
        </>
      ) : (
        <>
          <h3 className={HEADING}>{t(lang, "reports.program", { name })}</h3>
          {place && target ? (
            <>
              <div className="flex items-center gap-4 rounded-[18px] bg-pill p-2.5 pr-3" data-twa-place={adjustment?.kind ?? "as-written"}>
                <span
                  aria-hidden
                  className={`h-[68px] w-[102px] flex-none overflow-hidden rounded-xl ${place.shown.off ? "opacity-40 grayscale" : ""}`}
                >
                  <Still videoId={place.shown.videoId} vertical={place.shown.vertical} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{place.shown.name}</span>
                  <span className="block text-[15px] leading-snug text-muted-foreground">
                    {place.shown.off
                      ? t(lang, "reports.isSkipped", { name })
                      : place.shown.was
                        ? t(lang, "reports.insteadOf", { exercise: place.shown.was })
                        : place.shown.dose}
                  </span>
                </span>
                {adjustment && (
                  <button type="button" disabled={busy} onClick={() => run(() => putBackExercise(adjustment.id))} className={`${DESK_BUTTON} flex-none bg-surface px-4 text-foreground`}>
                    {t(lang, adjustment.kind === "skip" ? "reports.putBack" : "ed.undo")}
                  </button>
                )}
              </div>
              {adjustment ? (
                <Sent key={adjustment.id} lang={lang} client={client} adjustment={adjustment} busy={busy} run={run} />
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => run(() => skipExercise(target))} className={DESK_QUIET}>
                    {t(lang, "reports.skip")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setPicking(true)} className={DESK_QUIET}>
                    {t(lang, "reports.change")}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="text-muted-foreground">{t(lang, "reports.gone", { name })}</p>
          )}
        </>
      )}

      <Answer lang={lang} report={report} client={client} more={!!adjustment} busy={busy} run={run} />
    </article>
  );
}

type Run = (action: () => Promise<DeskResult>, after?: () => void) => void;

/** What the client reads about the skip or the change; his own words if he wants. */
function Sent({ lang, client, adjustment, busy, run }: { lang: Lang; client: DeskClient; adjustment: Adjustment; busy: boolean; run: Run }) {
  const text = adjustmentText(client.lang, adjustment, client.firstName);
  const [editing, setEditing] = useState(false);
  return (
    <section data-twa-sent>
      <h3 className={HEADING}>{t(lang, "reports.sent", { name: client.firstName })}</h3>
      {editing ? (
        <Editor
          lang={lang}
          label={t(lang, "reports.message", { name: client.firstName })}
          textLang={client.lang}
          initial={text}
          save={t(lang, "common.save")}
          busy={busy}
          onSave={(message) => run(() => saveAdjustmentMessage({ id: adjustment.id, message }), () => setEditing(false))}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <p lang={client.lang} className={`${BUBBLE} bg-[var(--bubble-own)]`}>
            {text}
          </p>
          <button type="button" onClick={() => setEditing(true)} className={`${DESK_QUIET} mt-2.5`}>
            {t(lang, "reports.editMessage")}
          </button>
        </>
      )}
    </section>
  );
}

function Answer({
  lang,
  report,
  client,
  more,
  busy,
  run,
}: {
  lang: Lang;
  report: DeskReport;
  client: DeskClient;
  /** He skipped or changed it already: this is something on top. */
  more: boolean;
  busy: boolean;
  run: Run;
}) {
  const [editing, setEditing] = useState(false);
  const name = client.firstName;
  if (report.answer && !editing) {
    return (
      <section data-twa-answered>
        <h3 className={HEADING}>{t(lang, "reports.yourAnswer")}</h3>
        <p lang={client.lang} className={`${BUBBLE} bg-[var(--bubble-own)]`}>
          {report.answer}
        </p>
        <p className="mt-2.5 text-[15px] text-muted-foreground">{t(lang, "reports.sees", { name })}</p>
        <button type="button" onClick={() => setEditing(true)} className={`${DESK_QUIET} mt-2.5`}>
          {t(lang, "reports.editAnswer")}
        </button>
      </section>
    );
  }
  return (
    <section data-twa-answer>
      <h3 className={HEADING}>{more ? t(lang, "reports.addMore") : t(lang, "reports.answerTo", { name })}</h3>
      <Editor
        key={report.answer ?? ""}
        lang={lang}
        label={t(lang, "reports.message", { name })}
        textLang={client.lang}
        initial={report.answer ?? ""}
        quick={report.answer ? undefined : ["reports.quick1", "reports.quick2", "reports.quick3"].map((key) => t(client.lang, key))}
        save={t(lang, report.answer ? "common.save" : "reports.send")}
        busy={busy}
        // Emptied, a sent answer is taken back.
        mayBeEmpty={!!report.answer}
        onSave={(answer) => run(() => answerReport({ id: report.id, answer }), () => setEditing(false))}
        onCancel={report.answer ? () => setEditing(false) : undefined}
      />
    </section>
  );
}

function Editor({
  lang,
  label,
  textLang,
  initial,
  quick,
  save,
  busy,
  mayBeEmpty = true,
  onSave,
  onCancel,
}: {
  lang: Lang;
  label: string;
  /** The client's language. */
  textLang: Lang;
  initial: string;
  quick?: string[];
  save: ReactNode;
  busy: boolean;
  mayBeEmpty?: boolean;
  onSave: (text: string) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() || mayBeEmpty) onSave(text.trim());
      }}
    >
      {quick && (
        <div className="mb-2.5 flex flex-wrap gap-2" data-twa-quick>
          {quick.map((line) => (
            <button
              key={line}
              type="button"
              lang={textLang}
              onClick={() => {
                setText((was) => (was.trim() ? `${was.trimEnd()} ${line}` : line));
                document.getElementById(id)?.focus({ preventScroll: true });
              }}
              className={`${DESK_QUIET} text-left font-semibold`}
            >
              {line}
            </button>
          ))}
        </div>
      )}
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        lang={textLang}
        rows={3}
        maxLength={TEXT_MAX}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={FIELD}
      />
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="submit" disabled={busy || (!mayBeEmpty && !text.trim())} className={DESK_MAIN}>
          {save}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={DESK_QUIET}>
            {t(lang, "common.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
