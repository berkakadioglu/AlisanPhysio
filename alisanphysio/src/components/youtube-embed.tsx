"use client";

import { useState } from "react";
import { youtubePlayerUrl, youtubeThumb } from "@/lib/youtube";

/**
 * Responsive 16:9 YouTube player with a click-to-load facade: we show the
 * lightweight thumbnail and only load the (privacy-friendly nocookie) iframe
 * once the viewer taps play, so the page stays fast. The player plays inline
 * on iPhone (playsinline=1, see youtubePlayerUrl), never fullscreen-only. Used on the client
 * program page, the admin library preview and the programme editor.
 * `autoplay` starts straight in the playing state (the editor's thumbnail
 * click already was the "play" tap); key the embed by video id so a new video
 * gets a fresh facade.
 */
export default function YouTubeEmbed({
  id,
  title,
  playLabel,
  autoplay = false,
}: {
  id: string;
  title: string;
  /** Translated accessible name of the play button (e.g. t("prog.playVideo", { name })). */
  playLabel: string;
  autoplay?: boolean;
}) {
  const [play, setPlay] = useState(autoplay);

  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-video-tile">
      {play ? (
        <iframe
          src={youtubePlayerUrl(id)}
          title={title}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          // YouTube refuses to play without a Referer ("Error 153"). The private
          // link page sends none (Referrer-Policy: no-referrer), so the player
          // gets the site's ORIGIN only, never the path with the token.
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlay(true)}
          aria-label={playLabel}
          className="group relative block h-full w-full"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={youtubeThumb(id)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/30">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-play-badge shadow-lg transition group-hover:scale-105">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="ml-0.5 h-6 w-6 text-play-badge-fg"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
