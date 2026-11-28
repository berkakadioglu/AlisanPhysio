"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Apple,
  ArrowRight,
  ChevronDown,
  ListChecks,
  MessageSquare,
  MonitorPlay,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { MARKETING } from "@/lib/marketing-content";

export type PlanItemId = (typeof MARKETING.plans.included)[number]["id"];

export interface PlanBandItem {
  id: PlanItemId;
  title: string;
  short: string;
  detail: string;
}

const ICONS: Record<PlanItemId, LucideIcon> = {
  program: ListChecks,
  videos: MonitorPlay,
  nutrition: Apple,
  messages: MessageSquare,
  review: TrendingUp,
};

/**
 * A small abstract drawing per item (no fake app screens). Its resting state
 * is the finished drawing; with `play` it animates once (CSS, only without
 * prefers-reduced-motion). Callers remount it with a new key to replay.
 */
function PlanArt({ kind, play }: { kind: PlanItemId; play: boolean }) {
  return (
    <span className={`twa-plan-art twa-plan-art--${kind}`} aria-hidden="true" data-twa-play={play ? "" : undefined}>
      {kind === "program" && (
        <span className="twa-plan-art__rows">
          {[0, 1, 2].map((row) => (
            <span key={row} className="twa-plan-art__row">
              <span />
              <span />
              <span />
            </span>
          ))}
        </span>
      )}
      {kind === "videos" && (
        <span className="twa-plan-art__screen">
          <span className="twa-plan-art__badge">
            <svg viewBox="0 0 16 16">
              <path d="M5 3.5v9l7.5-4.5z" />
            </svg>
          </span>
        </span>
      )}
      {kind === "nutrition" && (
        <span className="twa-plan-art__bars">
          {[0, 1, 2].map((bar) => (
            <span key={bar} className="twa-plan-art__bar">
              <span />
            </span>
          ))}
        </span>
      )}
      {kind === "messages" && (
        <span className="twa-plan-art__chat">
          <span className="twa-plan-art__bubble" />
          <span className="twa-plan-art__bubble" />
        </span>
      )}
      {kind === "review" && (
        <svg className="twa-plan-art__trend" viewBox="0 0 124 56" fill="none">
          <path d="M4 48 L30 42 L54 35 L78 25 L102 21 L118 10" pathLength={100} />
          <circle cx="118" cy="10" r="3.5" />
        </svg>
      )}
    </span>
  );
}

const TAB_ID = (id: PlanItemId) => `twa-plan-tab-${id}`;
const PANEL_ID = "twa-plan-panel";

/**
 * What the plan includes (home page, #plans). Tablet and up: five tiles as a
 * tablist, then a detail strip (the tabpanel) for the selected tile. Phones:
 * the same five items as an accordion. Both are server-rendered (first tile
 * selected, first item open) and CSS shows one of them per breakpoint.
 * Selecting a tile or opening an item plays its drawing once; the first one
 * also plays once when the band first scrolls into view.
 */
export default function PlanBand({
  items,
  label,
  sampleHref,
  sampleLabel,
}: {
  items: PlanBandItem[];
  /** The tablist's accessible name ("What's included"). */
  label: string;
  /** "/p/<token>" of the public sample program, or null (no link). */
  sampleHref: string | null;
  sampleLabel: string;
}) {
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState<number | null>(0);
  // Bumped on every play; part of the drawing's key, so each play remounts it.
  const [tabPlay, setTabPlay] = useState(0);
  const [foldPlay, setFoldPlay] = useState(0);
  // The detail sentence fades in only after the visitor changed the selection.
  const [changed, setChanged] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        // First view: play the selected tile / open item once, unless the visitor already did.
        setTabPlay((n) => (n === 0 ? 1 : n));
        setFoldPlay((n) => (n === 0 ? 1 : n));
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function select(index: number) {
    if (index !== selected) setChanged(true);
    setSelected(index);
    setTabPlay((n) => n + 1);
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const last = items.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = selected === last ? 0 : selected + 1;
        break;
      case "ArrowLeft":
        next = selected === 0 ? last : selected - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  }

  function toggle(index: number) {
    if (open === index) {
      setOpen(null);
      return;
    }
    setOpen(index);
    setFoldPlay((n) => n + 1);
  }

  const current = items[selected];

  return (
    <div ref={rootRef} className="twa-plans__band">
      <div role="tablist" aria-label={label} className="twa-plans__tiles" onKeyDown={onTabKey}>
        {items.map((item, index) => {
          const isSelected = index === selected;
          const playing = isSelected && tabPlay > 0;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={TAB_ID(item.id)}
              aria-selected={isSelected}
              aria-controls={PANEL_ID}
              aria-labelledby={`${TAB_ID(item.id)}-title`}
              aria-describedby={`${TAB_ID(item.id)}-text`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => select(index)}
              className="twa-plans__tile"
            >
              <span className="twa-plans__tile-art">
                <PlanArt key={playing ? `play-${tabPlay}` : "still"} kind={item.id} play={playing} />
              </span>
              <span id={`${TAB_ID(item.id)}-title`} className="twa-plans__tile-title">
                {item.title}
              </span>
              <span id={`${TAB_ID(item.id)}-text`} className="twa-plans__tile-text">
                {item.short}
              </span>
            </button>
          );
        })}
      </div>
      {/* Every kicker and sentence sits in the same grid cell, only the current
          one visible: the strip keeps the height and text position of the
          longest one, so switching tiles never moves the booking card. */}
      <div id={PANEL_ID} role="tabpanel" aria-labelledby={TAB_ID(current.id)} tabIndex={0} className="twa-plans__detail">
        <div className="twa-plans__detail-stack">
          {items.map((item, index) => (
            <p
              key={item.id}
              className="twa-plans__detail-kicker"
              aria-hidden={index === selected ? undefined : true}
              data-twa-current={index === selected ? "" : undefined}
            >
              {`${index + 1} / ${items.length} · ${item.title}`}
            </p>
          ))}
        </div>
        <div className="twa-plans__detail-stack twa-plans__detail-texts">
          {items.map((item, index) => (
            <p
              key={item.id}
              className="twa-plans__detail-text"
              aria-hidden={index === selected ? undefined : true}
              data-twa-current={index === selected ? "" : undefined}
              data-twa-play={index === selected && changed ? "" : undefined}
            >
              {item.detail}
            </p>
          ))}
        </div>
        {sampleHref && (
          <a href={sampleHref} className="twa-plans__sample">
            {sampleLabel}
            <ArrowRight aria-hidden />
          </a>
        )}
      </div>

      <div className="twa-plans__accordion">
        {items.map((item, index) => {
          const isOpen = index === open;
          const playing = isOpen && foldPlay > 0;
          const Icon = ICONS[item.id];
          const buttonId = `twa-plan-fold-${item.id}`;
          const panelId = `${buttonId}-panel`;
          return (
            <div key={item.id} className="twa-plans__fold" data-twa-open={isOpen ? "" : undefined}>
              <h3 className="twa-plans__fold-heading">
                <button
                  type="button"
                  id={buttonId}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(index)}
                  className="twa-plans__fold-button"
                >
                  <span className="twa-plans__fold-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="twa-plans__fold-title">{item.title}</span>
                  <ChevronDown className="twa-plans__fold-chevron" aria-hidden />
                </button>
              </h3>
              <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isOpen} className="twa-plans__fold-panel">
                <span className="twa-plans__fold-art">
                  <PlanArt key={playing ? `play-${foldPlay}` : "still"} kind={item.id} play={playing} />
                </span>
                <p>{item.detail}</p>
              </div>
            </div>
          );
        })}
        {sampleHref && (
          <a href={sampleHref} className="twa-plans__sample">
            {sampleLabel}
            <ArrowRight aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}
