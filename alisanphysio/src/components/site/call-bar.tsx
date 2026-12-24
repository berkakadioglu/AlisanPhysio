"use client";

/**
 * "Book a free call" at the foot of a visitor's phone. It comes once the
 * hero's own button has left the screen, and goes while the booking form or the
 * last section is there, and while a field has the focus (the keyboard is up).
 * Without the page's script it never appears; the page has its buttons.
 */
import { useEffect, useRef, useState } from "react";
import styles from "./call-bar.module.css";

/** The header's height, and a little of a section already counts as being there. */
const HEADER_PX = 64;
const SOME_PX = 90;

export default function CallBar({ label, note }: { label: string; note: string }) {
  const [on, setOn] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    const box = (id: string) => document.querySelector(id)?.getBoundingClientRect();
    const look = () => {
      request.current = 0;
      const [hero, form, last] = [box("#hero a[href='#book']"), box("#book"), box("#closing")];
      const field = document.activeElement?.matches("input, select, textarea") ?? false;
      const away = hero !== undefined && hero.bottom < HEADER_PX;
      const booking = form !== undefined && form.top < window.innerHeight - SOME_PX && form.bottom > SOME_PX;
      const ending = last !== undefined && last.top < window.innerHeight - SOME_PX;
      setOn(away && !booking && !ending && !field);
    };
    const later = () => {
      request.current ||= requestAnimationFrame(look);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      cancelAnimationFrame(request.current);
      request.current = 0;
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);

  return (
    <div className={styles.foot} data-on={on || undefined} inert={!on} data-twa-call>
      <a href="#book">{label}</a>
      <p>{note}</p>
    </div>
  );
}
