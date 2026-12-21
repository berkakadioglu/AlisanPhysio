"use client";

/** The lines of the chat: Alişan's note for the month, his messages, and short lines with one place to go. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { markMessageRead } from "@/app/dashboard/actions";
import RichText from "@/components/rich-text";
import { t, type Lang } from "@/lib/i18n";
import type { PainReport } from "@/lib/pain";
import type { ChatItem } from "@/lib/program-home";
import { isRichTextEmpty, richTextToPlain } from "@/lib/rich-text";
import LinkPulse from "./link-pulse";
import styles from "./client-home.module.css";

/** About three lines on a phone; a longer note starts folded. */
const FOLD_CHARS = 150;
const FOLD_LINES = 3;

export function DayChip({ children }: { children: ReactNode }) {
  return (
    <p className="self-center rounded-[9px] bg-pill px-[11px] py-[3px] text-center text-[13px] font-medium text-muted-foreground">
      {children}
    </p>
  );
}

export function Bubble({ children, ref }: { children: ReactNode; ref?: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={ref} className={styles.bubble} data-twa-bubble>
      {children}
    </div>
  );
}

function Time({ children }: { children: string }) {
  return <span className="block text-right text-[12.5px] leading-[1.2] tabular-nums text-muted-foreground">{children}</span>;
}

export function NoteBubble({
  lang,
  item,
  scroller,
}: {
  lang: Lang;
  item: Extract<ChatItem, { kind: "note" }>;
  scroller: RefObject<HTMLDivElement | null>;
}) {
  const long = useMemo(() => {
    const plain = richTextToPlain(item.notes).trim();
    return plain.length > FOLD_CHARS || plain.split("\n").filter((line) => line.trim()).length > FOLD_LINES;
  }, [item.notes]);
  const [open, setOpen] = useState(false);
  const bubble = useRef<HTMLDivElement>(null);
  /** Where the bubble began before the tap. */
  const before = useRef<number | null>(null);
  const bodyId = useId();

  // The chat holds on to its newest line, so a note that grows would jump up
  // and away: it is put back, and the note opens downwards under the finger.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (before.current === null || !bubble.current || !box) return;
    const wanted = Math.max(before.current, box.getBoundingClientRect().top + 8);
    before.current = null;
    box.scrollBy({ top: bubble.current.getBoundingClientRect().top - wanted, behavior: "instant" });
  }, [open, scroller]);

  return (
    <Bubble ref={bubble}>
      {item.title && <p className="mb-0.5 font-bold">{item.title}</p>}
      {!isRichTextEmpty(item.notes) && (
        <div id={bodyId} className={long && !open ? styles.folded : undefined}>
          <RichText value={item.notes} className="!text-[length:inherit] !leading-[inherit]" />
        </div>
      )}
      {long ? (
        <div className="-mb-1.5 flex items-center justify-between gap-3">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => {
              before.current = bubble.current?.getBoundingClientRect().top ?? null;
              setOpen((v) => !v);
            }}
            className="-ml-3 min-h-11 px-3 text-[15px] font-semibold text-brand focus-visible:outline-2 focus-visible:outline-brand"
          >
            {t(lang, open ? "view.showLess" : "view.readMore")}
          </button>
          <Time>{item.time}</Time>
        </div>
      ) : (
        <Time>{item.time}</Time>
      )}
    </Bubble>
  );
}

export function MessageBubble({ item }: { item: Extract<ChatItem, { kind: "message" }> }) {
  const bubble = useRef<HTMLDivElement>(null);

  // Read means it was on the screen, not only on the page.
  useEffect(() => {
    if (!item.unread || !bubble.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      markMessageRead(item.id).catch(() => {});
    });
    seen.observe(bubble.current);
    return () => seen.disconnect();
  }, [item.id, item.unread]);

  return (
    <Bubble ref={bubble}>
      <p className="font-bold">{item.title}</p>
      {item.body && <p className="whitespace-pre-line">{item.body}</p>}
      <Time>{item.time}</Time>
    </Bubble>
  );
}

/** The client's own line, on the right. */
export function PainBubble({ lang, report, time }: { lang: Lang; report: PainReport; time: string }) {
  return (
    <div className={`${styles.bubble} ${styles.own}`} data-twa-bubble data-twa-own>
      <p>{t(lang, "pain.chat", { name: report.name, level: t(lang, `pain.${report.level}.low`) })}</p>
      {report.words && <p className="whitespace-pre-line">{report.words}</p>}
      <span className="block text-right text-[12.5px] leading-[1.3] tabular-nums opacity-75">
        {report.seenAt !== null ? t(lang, "pain.seen", { time }) : time}
      </span>
    </div>
  );
}

/** Alişan about one exercise: an answer, a skip, a change. */
export function AboutBubble({ item }: { item: Extract<ChatItem, { kind: "about" }> }) {
  return (
    <Bubble>
      <blockquote className="mb-1.5 mt-0.5 rounded-md border-l-[3px] border-brand bg-foreground/[0.07] px-2.5 py-1 text-sm">
        {item.exercise}
      </blockquote>
      <p className="whitespace-pre-line">{item.text}</p>
      <Time>{item.time}</Time>
    </Bubble>
  );
}

export function LineBubble({ item }: { item: Extract<ChatItem, { kind: "line" }> }) {
  return (
    <Bubble>
      <p>{item.text}</p>
      {item.action && (
        <Link
          href={item.action.href}
          className="mb-1 mt-2.5 flex min-h-11 items-center justify-center rounded-xl bg-foreground/10 px-4 text-[15px] font-bold transition active:scale-[.98] focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transform-none"
        >
          <LinkPulse>{item.action.label}</LinkPulse>
        </Link>
      )}
    </Bubble>
  );
}
