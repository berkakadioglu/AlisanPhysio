"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { youtubeEmbedUrl } from "@/lib/youtube";

/**
 * The intro video next to Alişan's name on the home page (only while
 * MARKETING.hero.videoId is set). One 16:9 box on the dark video tile for
 * every state, so nothing shifts while the poster loads: a tap loads the
 * YouTube player inline, with sound (no YouTube request before). previewLoop:
 * a short muted loop before the tap, unless the visitor prefers less motion.
 */
export default function HomeVideoCard({
  videoId,
  previewLoop,
  poster,
  caption,
  playLabel,
  videoTitle,
}: {
  videoId: string;
  previewLoop: string;
  poster: string;
  caption: string;
  playLabel: string;
  videoTitle: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const loopRef = useRef<HTMLVideoElement>(null);

  // The loop starts only after hydration, and only without a reduced-motion preference.
  useEffect(() => {
    if (!previewLoop) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setLoop(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [previewLoop]);

  useEffect(() => {
    const video = loopRef.current;
    if (!video) return;
    if (loop && !playing) void video.play().catch(() => setLoop(false));
    else video.pause();
  }, [loop, playing]);

  if (playing) {
    return (
      <div className="twa-video-card is-playing">
        <iframe
          src={`${youtubeEmbedUrl(videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
          title={videoTitle}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          // YouTube needs a Referer to play (Error 153 without one): the origin is enough.
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <button type="button" className="twa-video-card" onClick={() => setPlaying(true)} aria-label={playLabel}>
      <Image src={poster} alt="" fill sizes="(max-width: 980px) 100vw, 40vw" />
      {previewLoop && (
        <video
          ref={loopRef}
          className={`twa-video-card__loop${loop ? " is-on" : ""}`}
          src={previewLoop}
          poster={poster}
          muted
          loop
          playsInline
          preload={loop ? "auto" : "none"}
          aria-hidden
        />
      )}
      <span className="twa-video-card__shade" aria-hidden />
      <span className="twa-video-card__caption">{caption}</span>
      <span className="twa-video-card__play" aria-hidden>
        <Play fill="currentColor" />
      </span>
    </button>
  );
}
