"use client";

/**
 * The workout deck's ONE YouTube player. It is created once and stays in the
 * same place in the page (moving an iframe reloads it); another exercise only
 * loads another video into it. It is created while the client is still looking
 * at the days, so the first video starts at once.
 *
 * The page below it shows the exercise's still. The player appears over it
 * only when the video that belongs to THIS exercise really plays, and is gone
 * while the pages move: no black flash, no spinner. Nothing of ours is drawn
 * over it, YouTube's own controls work.
 *
 * - Refused to start by itself (Low Power Mode): the player is shown as it is,
 *   which is the still with YouTube's own play button. A tap on it plays.
 * - Not playable here (removed, private, embedding off): `onFailed`; the page
 *   offers "Open in YouTube".
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { linkYouTubePlayer, youtubeDeckUrl, type YouTubePlayerLink } from "@/lib/youtube";
import styles from "./deck.module.css";

const ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share";
/** Still not started, and not loading either: the browser said no without telling. */
const REFUSED_AFTER_MS = 3500;

type Status = { visit: number; kind: "playing" | "refused" | "failed" };

const noSubscribe = () => () => {};

export default function DeckPlayer({
  videoId,
  warmId,
  visit,
  open,
  moving,
  vertical,
  title,
  onFailed,
}: {
  /** The exercise on the screen; null when it has no video. */
  videoId: string | null;
  /** The video a day would most likely start with: prepared before the deck opens. */
  warmId: string | null;
  /** Another number for every exercise shown, also the same one again. */
  visit: number;
  open: boolean;
  /** The pages are moving: only the stills are shown. */
  moving: boolean;
  vertical: boolean;
  title: string;
  onFailed: (videoId: string) => void;
}) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const [first, setFirst] = useState<{ id: string; autoplay: boolean } | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<YouTubePlayerLink | null>(null);
  /** The video last asked of the player. */
  const askedRef = useRef<string | null>(null);
  /** What the messages are compared with. */
  const wantRef = useRef<{ id: string | null; visit: number }>({ id: null, visit: -1 });
  const onAirRef = useRef<{ id: string | null; state: number }>({ id: null, state: -1 });
  const failedRef = useRef(onFailed);

  useEffect(() => {
    failedRef.current = onFailed;
  }, [onFailed]);

  // Prepare the player when the page has nothing better to do, or with the
  // first touch, whichever comes first.
  useEffect(() => {
    if (first || !warmId || open) return;
    const make = () => {
      askedRef.current = warmId;
      setFirst((current) => current ?? { id: warmId, autoplay: false });
    };
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const idle = saving ? 0 : window.setTimeout(make, 600);
    window.addEventListener("pointerdown", make, { once: true, capture: true });
    return () => {
      window.clearTimeout(idle);
      window.removeEventListener("pointerdown", make, { capture: true });
    };
  }, [first, warmId, open]);

  const src = first && origin ? youtubeDeckUrl(first.id, origin, first.autoplay) : null;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !src) return;
    const link = linkYouTubePlayer(iframe, (update) => {
      const onAir = onAirRef.current;
      if (update.videoId) onAir.id = update.videoId;
      if (update.playerState !== undefined) onAir.state = update.playerState;
      const want = wantRef.current;
      if (!want.id || onAir.id !== want.id) return;
      const say = (kind: Status["kind"]) =>
        setStatus((s) => (s && s.visit === want.visit && s.kind === kind ? s : { visit: want.visit, kind }));
      if (update.error !== undefined) {
        say("failed");
        failedRef.current(want.id);
      } else if (onAir.state === 1) say("playing");
      else if (update.autoplayBlocked) say("refused");
    });
    linkRef.current = link;
    return () => {
      link.disconnect();
      linkRef.current = null;
    };
  }, [src]);

  // Another exercise, the deck opened or closed.
  useEffect(() => {
    wantRef.current = { id: open ? videoId : null, visit };
    if (!open || !videoId) {
      linkRef.current?.pause();
      return;
    }
    if (!linkRef.current) {
      // Opened before the player was prepared: it starts with this video.
      askedRef.current = videoId;
      const id = window.setTimeout(() => setFirst((current) => current ?? { id: videoId, autoplay: true }), 0);
      return () => window.clearTimeout(id);
    }
    if ((askedRef.current ?? onAirRef.current.id) === videoId) linkRef.current.play();
    else linkRef.current.load(videoId);
    askedRef.current = videoId;
    const id = window.setTimeout(() => {
      const { id: onAir, state } = onAirRef.current;
      if (onAir === videoId && state !== 1 && state !== 3) {
        setStatus((s) => (s?.visit === visit ? s : { visit, kind: "refused" }));
      }
    }, REFUSED_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [open, videoId, visit, src]);

  if (!src) return null;
  const shown = open && !moving && videoId !== null && status?.visit === visit && status.kind !== "failed";
  return (
    <div className={styles.player} data-twa-shown={shown || undefined} data-twa-tall={vertical || undefined} data-twa-player>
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
