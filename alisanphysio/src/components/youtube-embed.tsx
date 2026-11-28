"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import {
  linkYouTubePlayer,
  youtubeMutedLoopUrl,
  youtubePlayerUrl,
  youtubeThumb,
  type YouTubePlayerLink,
} from "@/lib/youtube";

const PLAYER_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";

const noSubscribe = () => () => {};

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
  mode = "default",
  soundOnLabel,
  muteLabel,
  flush = false,
}: {
  id: string;
  title: string;
  /** Translated accessible name of the play button (e.g. t("prog.playVideo", { name })). */
  playLabel: string;
  autoplay?: boolean;
  /**
   * "default": today's tap-to-play player (admin editor, library).
   * "muted-loop": the programme list and the workout. The tap plays MUTED
   * (no second tap on iOS), loops the one video, and a 44 px sound button
   * (top right) sends unMute / mute over the IFrame API.
   */
  mode?: "default" | "muted-loop";
  /** muted-loop: the sound button's translated labels (t("wo.soundOn") / t("wo.mute")). */
  soundOnLabel?: string;
  muteLabel?: string;
  /** No rounded corners (the workout video runs edge to edge). */
  flush?: boolean;
}) {
  const [play, setPlay] = useState(autoplay);
  // The page's origin for the IFrame API: null on the server and while
  // hydrating (same markup both sides), the real origin right after.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const mutedLoop = mode === "muted-loop";

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-video-tile${flush ? "" : " rounded-xl"}`}
    >
      {play && mutedLoop ? (
        origin ? (
          <MutedLoopPlayer
            id={id}
            title={title}
            origin={origin}
            soundOnLabel={soundOnLabel}
            muteLabel={muteLabel}
          />
        ) : (
          // Server render of an autoplaying embed: the poster until hydrated.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={youtubeThumb(id)} alt="" className="h-full w-full object-cover" />
        )
      ) : play ? (
        <iframe
          src={youtubePlayerUrl(id)}
          title={title}
          className="h-full w-full"
          allow={PLAYER_ALLOW}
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

/**
 * The muted-loop player: iOS lets an iframe autoplay only when muted, so the
 * one facade tap starts the video muted and looping, and our sound button
 * turns the sound on over the IFrame API (postMessage, no YouTube script).
 * The button follows the PLAYER's reported muted state; a refused unmute
 * falls back to muted playback (see linkYouTubePlayer), so it never claims
 * sound that is not playing. YouTube's own controls stay usable below it.
 */
function MutedLoopPlayer({
  id,
  title,
  origin,
  soundOnLabel,
  muteLabel,
}: {
  id: string;
  title: string;
  origin: string;
  soundOnLabel?: string;
  muteLabel?: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const link = linkYouTubePlayer(iframe, (update) => {
      if (typeof update.muted === "boolean") setMuted(update.muted);
    });
    linkRef.current = link;
    return () => {
      link.disconnect();
      linkRef.current = null;
    };
  }, []);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next); // optimistic; the player's next report confirms or corrects it
    linkRef.current?.setMuted(next);
  };

  return (
    <>
      <iframe
        ref={iframeRef}
        src={youtubeMutedLoopUrl(id, origin)}
        title={title}
        className="h-full w-full"
        allow={PLAYER_ALLOW}
        allowFullScreen
        // Origin-only Referer, as above (Error 153 without one).
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <button
        type="button"
        onClick={toggleSound}
        aria-label={muted ? soundOnLabel : muteLabel}
        className="absolute right-2.5 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-video-tile/75 text-video-tile-fg shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-play-badge"
      >
        {muted ? (
          <VolumeX aria-hidden className="h-5 w-5" />
        ) : (
          <Volume2 aria-hidden className="h-5 w-5" />
        )}
      </button>
    </>
  );
}
