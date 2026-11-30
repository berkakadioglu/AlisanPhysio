"use client";

/**
 * A row's 16:9 video thumbnail (the programme list, browse and workout mode)
 * and the Up next card's small one. With a video and `onPlay` it is the play
 * button; a finished row (workout mode) shows a check on a dark scrim instead
 * of the play badge. Without a video, or when its thumbnail does not load
 * (broken, or YouTube's 120×90 grey "no thumbnail" placeholder): a neutral
 * tile with a muted three-lines icon, never a button.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AlignLeft, Check } from "lucide-react";
import { isMissingYouTubeThumb, youtubeListThumb } from "@/lib/youtube";

/** 112×63 on phones, 144×81 from sm up (the same with or without a video). */
const ROW_TILE = "relative aspect-video w-[112px] flex-none overflow-hidden rounded-[10px] sm:w-[144px]";
/** The Up next card: 80×45. */
const CARD_TILE = "relative h-[45px] w-20 flex-none overflow-hidden rounded-lg";

/**
 * Videos whose thumbnail did not load, for the page's lifetime: a row that
 * closes again (its thumbnail remounts) and the Up next card show the tile at
 * once. Read through useSyncExternalStore with a server snapshot of "loads",
 * so the server render and hydration always show the picture.
 */
const missingThumbs = new Set<string>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function markMissing(videoId: string) {
  if (missingThumbs.has(videoId)) return;
  missingThumbs.add(videoId);
  for (const listener of listeners) listener();
}

function CheckDisc() {
  return (
    <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-play-badge text-play-badge-fg shadow-sm">
      <Check aria-hidden strokeWidth={3} className="h-4 w-4" />
    </span>
  );
}

export default function ExerciseThumb({
  videoId,
  size = "row",
  complete = false,
  onPlay,
  playLabel,
}: {
  videoId: string | null;
  size?: "row" | "card";
  /** Workout mode: the row is fully ticked. */
  complete?: boolean;
  /** The thumbnail is the play button (open the row and play its video). */
  onPlay?: () => void;
  playLabel?: string;
}) {
  const tile = size === "card" ? CARD_TILE : ROW_TILE;
  const imgRef = useRef<HTMLImageElement>(null);
  const missing = useSyncExternalStore(
    subscribe,
    () => videoId !== null && missingThumbs.has(videoId),
    () => false,
  );

  // The image may have failed (or loaded the placeholder) before hydration,
  // when React was not listening yet: check the finished image once mounted.
  useEffect(() => {
    const img = imgRef.current;
    if (videoId && img?.complete && isMissingYouTubeThumb(img.naturalWidth)) markMissing(videoId);
  }, [videoId]);

  if (!videoId || missing) {
    return (
      <span aria-hidden className={`${tile} flex items-center justify-center bg-pill`} data-twa-no-video>
        {complete ? (
          <CheckDisc />
        ) : (
          <AlignLeft className={`${size === "card" ? "h-4 w-4" : "h-[22px] w-[22px]"} text-muted-foreground`} strokeWidth={1.8} />
        )}
      </span>
    );
  }

  const picture = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={youtubeListThumb(videoId)}
        alt=""
        loading="lazy"
        decoding="async"
        // No Referer to YouTube's image host from any page (the private link's token never leaves).
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (isMissingYouTubeThumb(e.currentTarget.naturalWidth)) markMissing(videoId);
        }}
        onError={() => markMissing(videoId)}
        className="h-full w-full object-cover"
      />
      {complete ? (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-video-tile/60">
          <CheckDisc />
        </span>
      ) : (
        onPlay && (
          <span
            aria-hidden
            className="absolute left-1/2 top-1/2 flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-play-badge shadow-sm transition group-hover:scale-110 motion-reduce:transition-none"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="ml-px h-3 w-3 text-play-badge-fg">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        )
      )}
    </>
  );

  if (!onPlay) {
    return (
      <span aria-hidden className={`${tile} block bg-video-tile`}>
        {picture}
      </span>
    );
  }

  return (
    // One tap opens the row; its video mounts and plays muted at once.
    <button
      type="button"
      onClick={onPlay}
      aria-label={playLabel}
      className={`${tile} group block bg-video-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
    >
      {picture}
    </button>
  );
}
