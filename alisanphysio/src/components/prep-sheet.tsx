"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

const noSubscribe = () => () => {};

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * "Help Alişan prepare?" right after a free call is booked: a bottom sheet on
 * phones, a centred dialog from 768px. Modal (role="dialog", aria-modal),
 * focus starts on "Answer now" and stays inside (Tab / Shift+Tab cycle); Esc,
 * the scrim and "Maybe later" close it, and the caller returns focus.
 * "Answer now" is a real link to /assessment?prep=1: `onAnswer` runs first
 * (it stores the booking's details in sessionStorage, never in the URL).
 *
 * It is portalled into the public `.twa` scope (its colour tokens live there),
 * so no transformed ancestor can trap the fixed overlay.
 */
export default function PrepSheet({
  booked,
  title,
  body,
  answer,
  later,
  href,
  onAnswer,
  onClose,
}: {
  booked: string;
  title: string;
  body: string;
  answer: string;
  later: string;
  href: string;
  onAnswer: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLAnchorElement>(null);
  // True only in the browser (false on the server and while hydrating), so the portal is client-only.
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!inBrowser) return;
    answerRef.current?.focus();
    // The page behind stays put while the sheet is open.
    const html = document.documentElement;
    const previous = html.style.overflow;
    html.style.overflow = "hidden";

    function onKeyDown(event: KeyboardEvent) {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && panel.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      html.style.overflow = previous;
    };
  }, [inBrowser]);

  if (!inBrowser) return null;
  const host = document.querySelector<HTMLElement>(".twa") ?? document.body;

  return createPortal(
    <div className="twa-prep-sheet">
      <div className="twa-prep-sheet__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="twa-prep-sheet__panel"
      >
        <span className="twa-prep-sheet__grip" aria-hidden="true" />
        <p className="twa-prep-sheet__booked">
          <CheckCircle2 aria-hidden />
          <span>{booked}</span>
        </p>
        <h2 id={titleId} className="twa-prep-sheet__title">
          {title}
        </h2>
        <p id={bodyId} className="twa-prep-sheet__body">
          {body}
        </p>
        <div className="twa-prep-sheet__actions">
          <Link ref={answerRef} href={href} onClick={onAnswer} className="twa-button twa-button--primary">
            {answer}
            <ArrowRight aria-hidden />
          </Link>
          <button type="button" onClick={onClose} className="twa-button twa-button--secondary">
            {later}
          </button>
        </div>
      </div>
    </div>,
    host,
  );
}
