/**
 * Small shared pieces of workout mode: the video thumbnail (or a quiet tile)
 * and the thin progress bar. No hooks.
 */
import { youtubeListThumb } from "@/lib/youtube";

/** A 16:9 thumbnail of the exercise's video, or a quiet tile when it has none. Decorative. */
export function Thumb({ videoId, className }: { videoId: string | null; className: string }) {
  if (!videoId) return <span aria-hidden className={`block flex-none bg-pill ${className}`} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={youtubeListThumb(videoId)}
      alt=""
      aria-hidden
      loading="lazy"
      className={`block flex-none bg-video-tile object-cover ${className}`}
    />
  );
}

/** One thin bar (no visible numbers): done + skipped of all exercises. */
export function ProgressBar({ fraction, label }: { fraction: number; label: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-1.5 w-full overflow-hidden rounded-full bg-pill"
    >
      <div
        className="h-full rounded-full bg-brand motion-safe:transition-[width] motion-safe:duration-300"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
