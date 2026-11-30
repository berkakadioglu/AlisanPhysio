"use client";

/**
 * The open row's video in the programme list and the workout (browse rows,
 * workout rows, the one-exercise day): edge to edge on phones (16:9, flush),
 * rounded and at most max-w-xl from sm up. It is rendered as soon as the row
 * opens (no facade tap) and plays muted and looping while at least half of it
 * is on screen, one video at a time, with YouTube's own controls (see
 * components/youtube-embed, mode "muted-loop"). A video that cannot play shows
 * a calm "Video unavailable" box with a "Watch on YouTube" link instead.
 */
import { t, type Lang } from "@/lib/i18n";
import type { ViewExercise } from "@/lib/programme-view";
import YouTubeEmbed from "@/components/youtube-embed";
import type { RowGutter } from "./workout-row";

export function RowVideo({
  lang,
  exercise,
  videoId,
  gutter,
}: {
  lang: Lang;
  exercise: ViewExercise;
  videoId: string;
  gutter: RowGutter;
}) {
  return (
    <div className={`${gutter.bleed} sm:max-w-xl`}>
      <YouTubeEmbed
        id={videoId}
        title={exercise.name}
        mode="muted-loop"
        labels={{ unavailable: t(lang, "view.video.unavailable"), watchOnYouTube: t(lang, "view.video.watch") }}
        flush
        className="sm:rounded-xl"
      />
    </div>
  );
}
