"use client";

/**
 * The workout deck's ONE YouTube player. It is created once and stays in the
 * same place in the page (moving an iframe reloads it); another exercise only
 * loads another video into it. It is created while the client is still looking
 * at the days, so that the tap on a video starts it at once.
 *
 * It plays only what the client tapped (`tap`), always without sound, and
 * stops the moment that is over: another exercise, a sheet, the days. The page
 * below it shows the exercise's still. The player appears over it when the
 * tapped video really plays: no black flash, no spinner of YouTube's. Nothing
 * of ours is drawn over it, YouTube's own controls work.
 *
 * - The browser refused to start it (Low Power Mode), or it takes too long: the
 *   player is shown as it is, with YouTube's own play button.
 * - Not playable here (removed, private, embedding off): `onFailed`; the page
 *   offers "Open in YouTube".
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { linkYouTubePlayer, youtubeDeckUrl, type YouTubePlayerLink } from "@/lib/youtube";
import styles from "./deck.module.css";

const ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share";
/** Still not playing: the player is shown as it is. */
const LATE_AFTER_MS = 3500;
/** No player at all (no connection): the page has its play button back. */
const GIVE_UP_AFTER_MS = 15_000;

/** One tap on a video. */
export interface VideoTap {
  id: string;
  /** Another number for every tap: the player answers for this one only. */
  n: number;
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
}: {
  /** What should play now; null = nothing. */
  tap: VideoTap | null;
  /** The video the client would most likely tap first: the player is prepared with it. */
  warmId: string | null;
  vertical: boolean;
  title: string;
  onFailed: (videoId: string) => void;
  onGiveUp: () => void;
}) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const [first, setFirst] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  /** What the messages are compared with; `late`: it had its time to start. */
  const wantRef = useRef<{ tap: VideoTap | null; late: boolean }>({ tap: null, late: false });
  const onAirRef = useRef<{ id: string | null; state: number }>({ id: null, state: -1 });
  const callsRef = useRef({ onFailed, onGiveUp });

  useEffect(() => {
    callsRef.current = { onFailed, onGiveUp };
  }, [onFailed, onGiveUp]);

  // Prepare the player when the page has nothing better to do, or with the
  // first touch, whichever comes first. Nothing plays yet.
  useEffect(() => {
    if (first || !warmId) return;
    const make = () => setFirst((current) => current ?? warmId);
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const idle = saving ? 0 : window.setTimeout(make, 600);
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
      } else if (onAir.state === 1 || update.autoplayBlocked || late) say("shown");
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
      wantRef.current = { tap, late: true };
      if (onAirRef.current.id === tap.id) setStatus((s) => (s?.n === tap.n ? s : { n: tap.n, kind: "shown" }));
    }, LATE_AFTER_MS);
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
