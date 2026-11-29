"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { DEFAULT_LANG, t } from "@/lib/i18n";
import {
  YOUTUBE_LOOP_START,
  linkYouTubePlayer,
  reduceYouTubeLoop,
  youtubeMutedLoopUrl,
  youtubePlayerUrl,
  youtubeThumb,
  type YouTubeLoopState,
  type YouTubePlayerLink,
} from "@/lib/youtube";

const PLAYER_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";

const noSubscribe = () => () => {};

/** The muted-loop control row's translated texts (the callers pass i18n strings). */
export type YouTubeLoopLabels = {
  /** Sound button while muted (t("wo.soundOn")). */
  soundOn: string;
  /** Sound button while the sound is on (t("wo.mute")). */
  mute: string;
  /** Play button while paused (t("wo.player.play")). */
  play: string;
  /** Pause button while playing (t("wo.player.pause")). */
  pause: string;
  /** Status while playing muted (t("wo.player.muted")). */
  playingMuted: string;
  /** Status while playing with sound (t("wo.player.sound")). */
  playingSound: string;
  /** Status while paused (t("wo.player.paused")). */
  paused: string;
};

/** Only if a caller forgot `labels`: the English catalog, never empty buttons. */
const FALLBACK_LABEL_KEYS: Record<keyof YouTubeLoopLabels, string> = {
  soundOn: "wo.soundOn",
  mute: "wo.mute",
  play: "wo.player.play",
  pause: "wo.player.pause",
  playingMuted: "wo.player.muted",
  playingSound: "wo.player.sound",
  paused: "wo.player.paused",
};

/** One pill button of the control row: 44 px tall, token colours, visible focus. */
const ROW_BUTTON =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-3.5 text-sm font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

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
  labels,
  flush = false,
  className,
  controlsClassName,
}: {
  id: string;
  title: string;
  /** Translated accessible name of the play button (e.g. t("prog.playVideo", { name })). */
  playLabel: string;
  autoplay?: boolean;
  /**
   * "default": today's tap-to-play player (admin editor, library).
   * "muted-loop": the programme list and the workout. The tap plays MUTED
   * (no second tap on iOS), loops the one video without YouTube's control
   * bar, and a row BELOW the video (status, Pause / Play, Sound on / Mute)
   * drives it over the IFrame API. Nothing sits on top of the live player.
   */
  mode?: "default" | "muted-loop";
  /** muted-loop: the control row's translated texts. */
  labels?: YouTubeLoopLabels;
  /** No rounded corners (the video runs edge to edge). */
  flush?: boolean;
  /** Appended to the 16:9 box (e.g. "sm:rounded-xl" with `flush`). */
  className?: string;
  /** muted-loop: appended to the control row below the video (e.g. a side
   *  gutter when the video runs edge to edge but the row should not). */
  controlsClassName?: string;
}) {
  const [play, setPlay] = useState(autoplay);
  // The page's origin for the IFrame API: null on the server and while
  // hydrating (same markup both sides), the real origin right after.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const mutedLoop = mode === "muted-loop";
  // muted-loop: at least 200 px tall (YouTube's minimum player size) on very
  // narrow screens; the player letterboxes inside.
  const box = `relative aspect-video w-full overflow-hidden bg-video-tile${mutedLoop ? " min-h-[200px]" : ""}${
    flush ? "" : " rounded-xl"
  }${className ? ` ${className}` : ""}`;

  const facade = (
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
  );

  if (!mutedLoop) {
    return (
      <div className={box}>
        {play ? (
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
          facade
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      {play && origin ? (
        <MutedLoopPlayer
          id={id}
          title={title}
          origin={origin}
          boxClassName={box}
          labels={labels}
          controlsClassName={controlsClassName}
        />
      ) : (
        <div className={box}>
          {play ? (
            // Server render of an autoplaying embed: the poster until hydrated.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={youtubeThumb(id)} alt="" className="h-full w-full object-cover" />
          ) : (
            facade
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The muted-loop player: iOS lets an iframe autoplay only when muted, so the
 * one facade tap starts the video muted and looping (controls=0: no YouTube
 * control bar), and the row below it pauses / plays and turns the sound on
 * over the IFrame API (postMessage, no YouTube script). YouTube's rules allow
 * nothing in front of a live player, so the 16:9 box holds the iframe alone.
 * The row follows the PLAYER's reports (reduceYouTubeLoop), after an
 * optimistic update on each tap; a refused unmute falls back to muted playback
 * (see linkYouTubePlayer), so it never claims sound that is not playing.
 */
function MutedLoopPlayer({
  id,
  title,
  origin,
  boxClassName,
  labels,
  controlsClassName,
}: {
  id: string;
  title: string;
  origin: string;
  boxClassName: string;
  labels?: YouTubeLoopLabels;
  controlsClassName?: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  const [state, setState] = useState<YouTubeLoopState>(YOUTUBE_LOOP_START);
  const label = (key: keyof YouTubeLoopLabels) => labels?.[key] ?? t(DEFAULT_LANG, FALLBACK_LABEL_KEYS[key]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const link = linkYouTubePlayer(iframe, (update) => setState((s) => reduceYouTubeLoop(s, update)));
    linkRef.current = link;
    return () => {
      link.disconnect();
      linkRef.current = null;
    };
  }, []);

  // Optimistic; the player's next report confirms or corrects it.
  const togglePlay = () => {
    const next = !state.playing;
    setState((s) => ({ ...s, playing: next }));
    linkRef.current?.setPlaying(next);
  };
  const toggleSound = () => {
    const next = !state.muted;
    // Sound on also plays (unMute + playVideo); Mute leaves a pause alone.
    setState((s) => ({ muted: next, playing: next ? s.playing : true }));
    linkRef.current?.setMuted(next);
  };

  const status = !state.playing
    ? label("paused")
    : state.muted
      ? label("playingMuted")
      : label("playingSound");

  return (
    <>
      <div className={boxClassName}>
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
      </div>
      <div
        className={`flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 pt-1.5${
          controlsClassName ? ` ${controlsClassName}` : ""
        }`}
        data-twa-player-controls
      >
        <p className="min-w-0 text-[13px] leading-snug text-muted-foreground">{status}</p>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          <button type="button" onClick={togglePlay} className={ROW_BUTTON}>
            {state.playing ? (
              <Pause aria-hidden className="h-[18px] w-[18px]" />
            ) : (
              <Play aria-hidden className="h-[18px] w-[18px]" />
            )}
            {state.playing ? label("pause") : label("play")}
          </button>
          <button type="button" onClick={toggleSound} className={ROW_BUTTON}>
            {state.muted ? (
              <Volume2 aria-hidden className="h-[18px] w-[18px]" />
            ) : (
              <VolumeX aria-hidden className="h-[18px] w-[18px]" />
            )}
            {state.muted ? label("soundOn") : label("mute")}
          </button>
        </div>
      </div>
    </>
  );
}
