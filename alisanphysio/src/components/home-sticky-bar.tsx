"use client";

import { useEffect, useState } from "react";

/**
 * Phone-only bottom bar ("Free 30-min call · … [Book]"). It slides in once the
 * hero has scrolled out of view and stays away while the booking section is
 * on screen. Without JavaScript (or IntersectionObserver) it never appears:
 * the hero and the band already carry the same call to action.
 */
export default function HomeStickyBar({
  label,
  text,
  cta,
  href = "#book",
}: {
  label: string;
  text: string;
  cta: string;
  href?: string;
}) {
  const [heroGone, setHeroGone] = useState(false);
  const [bookVisible, setBookVisible] = useState(false);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const hero = document.getElementById("hero");
    const book = document.getElementById("book");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === hero) setHeroGone(!entry.isIntersecting);
        if (entry.target === book) setBookVisible(entry.isIntersecting);
      }
    });
    if (hero) observer.observe(hero);
    if (book) observer.observe(book);
    return () => observer.disconnect();
  }, []);

  const shown = heroGone && !bookVisible;

  return (
    <div
      className={`twa-sticky-cta${shown ? " is-shown" : ""}`}
      role="region"
      aria-label={label}
      aria-hidden={!shown}
      inert={!shown}
    >
      <p>{text}</p>
      <a href={href} className="twa-button twa-button--primary">
        {cta}
      </a>
    </div>
  );
}
