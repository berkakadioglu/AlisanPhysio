"use client";

/**
 * The workout deck's ONE YouTube player. It is created once and stays in the
 * same place in the page (moving an iframe reloads it); another exercise only
 * loads another video into it. It is created while the client is still looking
 * at the days, so that the first video starts at once.
 *
 * It plays what it is given (`tap`): a video the client tapped, or the one of an
 * exercise whose page stands still (`auto`, lib/video-start). Always without
 * sound, and it stops the moment that is over: another exercise, a sheet, the
 * days. The page below it shows the exercise's still. The player appears over
 * it when the video really plays: no black flash, no spinner of YouTube's.
 * Nothing of ours is drawn over it, YouTube's own controls work.
 *
 * - The browser refused to start it (Low Power Mode), or it takes too long. A
 *   tapped one: the player is shown as it is, with YouTube's own play button.
 *   One that started by itself: `onGiveUp`, the still keeps its play button.
 * - The client paused it: `onPaused`, it is not started for them again.
 * - Not playable here (removed, private, embedding off): `onFailed`; the page
 *   offers "Open in YouTube".
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { START_LATE_MS } from "@/lib/video-start";
import { linkYouTubePlayer, youtubeDeckUrl, type YouTubePlayerLink } from "@/lib/youtube";
import styles from "./deck.module.css";

const ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share";
/** The player is made this long after the days are on the screen: nothing that is seen waits for it. */
const PREPARE_AFTER_MS = 200;
/** No player at all (no connection): the page has its play button back. */
const GIVE_UP_AFTER_MS = 15_000;

/** One start of a video. */
export interface VideoTap {
  id: string;
  /** Another number for every start: the player answers for this one only. */
  n: number;
  /** Nobody tapped: its page stood still. */
  auto?: boolean;
}

type Status = { n: number; kind: "shown" | "failed" };

const noSubscribe = () => () => {};

export default function DeckPlayer({
  tap,
  warmId,
  vertical,
  title,
  onFailed,
  onGiveUp,
  onPaused,
}: {
  /** What should play now; null = nothing. */
  tap: VideoTap | null;
  /** The video the client would most likely tap first: the player is prepared with it. */
  warmId: string | null;
  vertical: boolean;
  title: string;
  onFailed: (videoId: string) => void;
  /** It will not play: the still is all there is, with its play button. */
  onGiveUp: () => void;
  /** By the client, with YouTube's own controls (false: they went on). */
  onPaused?: (paused: boolean) => void;
}) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const [first, setFirst] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  /** What the messages are compared with; `late`: it had its time to start. */
  const wantRef = useRef<{ tap: VideoTap | null; late: boolean }>({ tap: null, late: false });
  const onAirRef = useRef<{ id: string | null; state: number }>({ id: null, state: -1 });
  const callsRef = useRef({ onFailed, onGiveUp, onPaused });
  /** This one was seen playing: from then on a pause is the client's. */
  const playedRef = useRef(0);

  useEffect(() => {
    callsRef.current = { onFailed, onGiveUp, onPaused };
  }, [onFailed, onGiveUp, onPaused]);

  // Prepare the player when the page has nothing better to do, or with the
  // first touch, whichever comes first. Nothing plays yet.
  useEffect(() => {
    if (first || !warmId) return;
    const make = () => setFirst((current) => current ?? warmId);
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const idle = saving ? 0 : window.setTimeout(make, PREPARE_AFTER_MS);
    window.addEventListener("pointerdown", make, { once: true, capture: true });
    return () => {
      window.clearTimeout(idle);
      window.removeEventListener("pointerdown", make, { capture: true });
    };
  }, [first, warmId]);

  const src = first && origin ? youtubeDeckUrl(first, origin) : null;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !src) return;
    const link = linkYouTubePlayer(iframe, (update) => {
      const onAir = onAirRef.current;
      if (update.videoId) onAir.id = update.videoId;
      if (update.playerState !== undefined) onAir.state = update.playerState;
      const { tap: wanted, late } = wantRef.current;
      if (!wanted || onAir.id !== wanted.id) return;
      const say = (kind: Status["kind"]) => setStatus((s) => (s?.n === wanted.n && s.kind === kind ? s : { n: wanted.n, kind }));
      if (update.error !== undefined) {
        say("failed");
        callsRef.current.onFailed(wanted.id);
      } else if (onAir.state === 1) {
        say("shown");
        if (update.playerState === 1) callsRef.current.onPaused?.(false);
        playedRef.current = wanted.n;
      } else if (update.autoplayBlocked && wanted.auto) callsRef.current.onGiveUp();
      else if (update.autoplayBlocked || late) say("shown");
      // In the background the browser pauses by itself: that is not the client's wish.
      if (update.playerState === 2 && playedRef.current === wanted.n && document.visibilityState === "visible") callsRef.current.onPaused?.(true);
    });
    linkRef.current = link;
    return () => {
      link.disconnect();
      linkRef.current = null;
    };
  }, [src]);

  // A tap, or the end of it.
  useEffect(() => {
    wantRef.current = { tap, late: false };
    if (!tap) {
      linkRef.current?.stop();
      return;
    }
    if (!linkRef.current) {
      // Tapped before the player was prepared: it is made with this video.
      const id = window.setTimeout(() => setFirst((current) => current ?? tap.id), 0);
      return () => window.clearTimeout(id);
    }
    // What the player last said was about an earlier tap.
    onAirRef.current.state = -1;
    linkRef.current.start(tap.id);
    const late = window.setTimeout(() => {
      if (playedRef.current === tap.n) return;
      // Nobody asked for it, or there is no connection any more: no black box.
      if (tap.auto || !navigator.onLine) return callsRef.current.onGiveUp();
      wantRef.current = { tap, late: true };
      if (onAirRef.current.id === tap.id) setStatus((s) => (s?.n === tap.n ? s : { n: tap.n, kind: "shown" }));
    }, START_LATE_MS);
    const giveUp = window.setTimeout(() => {
      if (onAirRef.current.id !== tap.id) callsRef.current.onGiveUp();
    }, GIVE_UP_AFTER_MS);
    return () => {
      window.clearTimeout(late);
      window.clearTimeout(giveUp);
    };
  }, [tap, src]);

  if (!src) return null;
  const shown = tap !== null && status?.n === tap.n && status.kind === "shown";
  return (
    <div
      className={styles.player}
      aria-hidden={!shown || undefined}
      data-twa-shown={shown || undefined}
      data-twa-tall={vertical || undefined}
      data-twa-player
    >
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        allow={ALLOW}
        allowFullScreen
        tabIndex={shown ? 0 : -1}
        // YouTube refuses to play without a Referer ("Error 153"). The private
        // link page sends none (Referrer-Policy: no-referrer), so the player
        // gets the site's ORIGIN only, never the path with the token.
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
