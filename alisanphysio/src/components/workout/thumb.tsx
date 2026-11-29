/**
 * A row's 16:9 video thumbnail (the programme list, browse and workout mode)
 * and the Up next card's small one. With a video and `onPlay` it is the play
 * button; a finished row (workout mode) shows a check on a dark scrim instead
 * of the play badge. Without a video: a neutral tile with a muted
 * three-lines icon, never a button. No hooks: server and client.
 */
import { AlignLeft, Check } from "lucide-react";
import { youtubeListThumb } from "@/lib/youtube";

/** 112×63 on phones, 144×81 from sm up (the same with or without a video). */
const ROW_TILE = "relative aspect-video w-[112px] flex-none overflow-hidden rounded-[10px] sm:w-[144px]";
/** The Up next card: 80×45. */
const CARD_TILE = "relative h-[45px] w-20 flex-none overflow-hidden rounded-lg";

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

  if (!videoId) {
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
      <img src={youtubeListThumb(videoId)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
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
    // One tap opens the row and plays the video (muted, so iOS needs no second tap).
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
