"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VideoOff } from "lucide-react";
import { DEFAULT_LANG, t } from "@/lib/i18n";
import {
  createYouTubeLoopCoordinator,
  isYouTubeId,
  linkYouTubePlayer,
  youtubeMutedLoopUrl,
  youtubePlayerUrl,
  youtubeThumb,
  youtubeWatchUrl,
  type YouTubeLoopHandle,
  type YouTubePlayerLink,
} from "@/lib/youtube";

const PLAYER_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share";

const noSubscribe = () => () => {};

/** The muted-loop player's translated texts (the callers pass i18n strings). */
export type YouTubeLoopLabels = {
  /** The calm box shown when the video cannot play (t("view.video.unavailable")). */
  unavailable: string;
  /** Its link to the video's page (t("view.video.watch")). */
  watchOnYouTube: string;
};

/** Only if a caller forgot `labels`: the English catalog, never an empty box. */
const FALLBACK_LABEL_KEYS: Record<keyof YouTubeLoopLabels, string> = {
  unavailable: "view.video.unavailable",
  watchOnYouTube: "view.video.watch",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** One video at a time across the page (see createYouTubeLoopCoordinator). */
const loops = createYouTubeLoopCoordinator();

type EmbedBase = {
  id: string;
  title: string;
  /** No rounded corners (the video runs edge to edge). */
  flush?: boolean;
  /** Appended to the 16:9 box (e.g. "sm:rounded-xl" with `flush`). */
  className?: string;
};

type DefaultProps = EmbedBase & {
  /** "default": the tap-to-play player (admin editor, library). */
  mode?: "default";
  /** Translated accessible name of the play button (e.g. t("prog.playVideo", { name })). */
  playLabel: string;
  /** Start straight in the playing state (the editor's thumbnail click already was the tap). */
  autoplay?: boolean;
  labels?: never;
};

type MutedLoopProps = EmbedBase & {
  /**
   * "muted-loop": the programme list and the workout. The player mounts at
   * once (no facade), autoplays muted and loops, with YouTube's own controls;
   * it plays while at least half of it is on screen and the page is visible,
   * one video at a time. Nothing sits on top of the live player.
   */
  mode: "muted-loop";
  /** The unavailable box's translated texts. */
  labels?: YouTubeLoopLabels;
  playLabel?: never;
  autoplay?: never;
};

/**
 * Responsive 16:9 YouTube player (privacy-friendly nocookie iframe). It plays
 * inline on iPhone (playsinline=1), never fullscreen-only.
 * - "default" (admin library preview, programme editor): a click-to-load
 *   facade, the lightweight thumbnail until the viewer taps play, so the page
 *   stays fast; key the embed by video id so a new video gets a fresh facade.
 * - "muted-loop" (the client's programme list and workout): see MutedLoopPlayer.
 */
export default function YouTubeEmbed(props: DefaultProps | MutedLoopProps) {
  const { id, title, flush = false, className } = props;
  const mutedLoop = props.mode === "muted-loop";
  // muted-loop: at least 200 px tall (YouTube's minimum player size) on very
  // narrow screens; the player letterboxes inside.
  const box = (background: string) =>
    `relative aspect-video w-full overflow-hidden ${background}${mutedLoop ? " min-h-[200px]" : ""}${
      flush ? "" : " rounded-xl"
    }${className ? ` ${className}` : ""}`;

  if (props.mode === "muted-loop") return <MutedLoopPlayer id={id} title={title} box={box} labels={props.labels} />;
  return <TapToPlayPlayer id={id} title={title} box={box("bg-video-tile")} playLabel={props.playLabel} autoplay={props.autoplay ?? false} />;
}

/** The default player: the thumbnail facade, then the iframe once tapped. */
function TapToPlayPlayer({
  id,
  title,
  box,
  playLabel,
  autoplay,
}: {
  id: string;
  title: string;
  box: string;
  playLabel: string;
  autoplay: boolean;
}) {
  const [play, setPlay] = useState(autoplay);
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
            referrerPolicy="no-referrer"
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
 * Reports the box's share on screen (IntersectionObserver at 0 and 0.5) to the
 * coordinator. While the player is fullscreen (YouTube's own button, the
 * Fullscreen API) it counts as fully on screen, so a relayout behind it never
 * pauses it. Without IntersectionObserver nothing is reported: the player
 * counts as on screen.
 */
function watchShare(box: HTMLElement, handle: YouTubeLoopHandle): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  let ratio = 1;
  const fullscreen = () => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const el = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    return el !== null && box.contains(el);
  };
  const push = () => handle.setVisibility(fullscreen() ? 1 : ratio);
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
      push();
    },
    { threshold: [0, 0.5] },
  );
  observer.observe(box);
  document.addEventListener("fullscreenchange", push);
  document.addEventListener("webkitfullscreenchange", push);
  return () => {
    observer.disconnect();
    document.removeEventListener("fullscreenchange", push);
    document.removeEventListener("webkitfullscreenchange", push);
  };
}

/**
 * The muted-loop player. Mounted as soon as its row opens: the iframe
 * autoplays muted (iOS allows that in an iframe with allow="autoplay" and
 * mute=1) and loops, with YouTube's own controls (controls=1: fullscreen,
 * sound, seeking). The page-wide coordinator pauses it while less than half of
 * it is on screen, while the page is hidden, or while a more recently opened
 * player plays, and plays it again when the rule says so, over the IFrame API
 * (postMessage playVideo / pauseVideo, no YouTube script). YouTube's rules
 * allow nothing in front of a live player, so the 16:9 box holds the iframe
 * alone. When the id is not a valid video id, or the player reports an error
 * (onError), the box turns into a calm "Video unavailable" with a "Watch on
 * YouTube" link (valid ids only; the link sends no Referer).
 */
function MutedLoopPlayer({
  id,
  title,
  box,
  labels,
}: {
  id: string;
  title: string;
  box: (background: string) => string;
  labels?: YouTubeLoopLabels;
}) {
  // The page's origin for the IFrame API: null on the server and while
  // hydrating (same markup both sides), the real origin right after.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const boxRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  const handleRef = useRef<YouTubeLoopHandle | null>(null);
  // The coordinator's latest choice; the URL autoplays, so "play" until told otherwise.
  const wantRef = useRef(true);
  const [failedId, setFailedId] = useState<string | null>(null);
  const valid = isYouTubeId(id);
  const unavailable = !valid || failedId === id;
  const live = origin !== null && !unavailable;
  const label = (key: keyof YouTubeLoopLabels) => labels?.[key] ?? t(DEFAULT_LANG, FALLBACK_LABEL_KEYS[key]);

  // One video at a time: register with the coordinator for as long as the
  // box is mounted (an unavailable box still counts as the row the viewer
  // opened last, so an older video does not start again behind it).
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onPage = () => loops.setPageVisible(document.visibilityState !== "hidden");
    onPage();
    document.addEventListener("visibilitychange", onPage);
    wantRef.current = true; // a (re)registered player starts as "asked to play" (the URL autoplays)
    const handle = loops.register((play) => {
      wantRef.current = play;
      linkRef.current?.setPlaying(play);
    });
    handleRef.current = handle;
    const stopWatching = watchShare(el, handle);
    return () => {
      stopWatching();
      document.removeEventListener("visibilitychange", onPage);
      handle.unregister();
      handleRef.current = null;
    };
  }, []);

  // The postMessage link while the iframe is there.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!live || !iframe) return;
    const link = linkYouTubePlayer(iframe, (update) => {
      if (update.error !== undefined) setFailedId(id);
      else handleRef.current?.report(update);
    });
    linkRef.current = link;
    // Told to pause before the iframe existed: sent once the player listens.
    if (!wantRef.current) link.setPlaying(false);
    return () => {
      link.disconnect();
      linkRef.current = null;
    };
  }, [live, id]);

  if (unavailable) {
    return (
      <div ref={boxRef} className={box("bg-pill")} role="group" aria-label={title} data-twa-video-unavailable>
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-4 text-center">
          <VideoOff aria-hidden className="h-6 w-6 text-muted-foreground" strokeWidth={1.8} />
          <p className="text-sm font-semibold text-muted-foreground">{label("unavailable")}</p>
          {valid && (
            <a
              href={youtubeWatchUrl(id)}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand ${FOCUS}`}
            >
              {label("watchOnYouTube")} <span aria-hidden>↗</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={boxRef} className={box("bg-video-tile")}>
      {live ? (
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
      ) : (
        // Server render: the poster until hydrated (no origin yet, so no
        // iframe and no hydration mismatch); the player comes right after.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={youtubeThumb(id)} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
      )}
    </div>
  );
}
