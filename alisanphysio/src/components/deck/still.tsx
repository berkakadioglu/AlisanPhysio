"use client";

/**
 * An exercise's picture: its video's still, or a drawn tile (khaki, a
 * dumbbell, the name) when it has no video or the still can't be loaded.
 * Never a play badge: the video starts by itself. `size` picks the file:
 * "small" for tiles and lists, "large" for the stage.
 */
import { useState } from "react";
import { youtubeListThumb, youtubeThumb } from "@/lib/youtube";
import styles from "./deck.module.css";

/** The width of YouTube's "no such picture" picture. */
const NO_STILL_PX = 120;

export function Dumbbell({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" aria-hidden className={className} fill="currentColor">
      <rect x="30" y="25" width="60" height="10" rx="3" />
      <rect x="18" y="6" width="13" height="48" rx="5" />
      <rect x="5" y="14" width="11" height="32" rx="4.5" />
      <rect x="0" y="26" width="8" height="8" rx="3" />
      <rect x="89" y="6" width="13" height="48" rx="5" />
      <rect x="104" y="14" width="11" height="32" rx="4.5" />
      <rect x="112" y="26" width="8" height="8" rx="3" />
    </svg>
  );
}

export default function Still({
  videoId,
  vertical = false,
  size = "small",
  name,
  lazy = false,
}: {
  videoId: string | null;
  vertical?: boolean;
  size?: "small" | "large";
  /** Written on the drawn tile of the stage. */
  name?: string;
  lazy?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!videoId || failed === videoId) {
    return (
      <span className={styles.drawn} data-twa-drawn>
        <Dumbbell />
        {name && <b>{name}</b>}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={size === "large" ? youtubeThumb(videoId) : youtubeListThumb(videoId)}
      alt=""
      draggable={false}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
      onError={() => setFailed(videoId)}
      // For a removed video YouTube sends a small grey picture instead of an error.
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth <= NO_STILL_PX) setFailed(videoId);
      }}
      // A vertical video's still sits between black bars in a wide file: cut them off.
      data-twa-tall={vertical || undefined}
      className={styles.still}
    />
  );
}
