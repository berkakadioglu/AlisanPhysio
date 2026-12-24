/**
 * YouTube URL helpers. Accepts the usual shapes Alişan might paste
 * (watch?v=, youtu.be/, /embed/, /shorts/, /live/, share links with ?si=, or a
 * bare 11-char id) and produces a privacy-friendly nocookie embed URL for the
 * client player.
 */

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
/** 11-char path words YouTube uses under /embed/ that are NOT video ids. */
const RESERVED = new Set(["videoseries", "live_stream"]);
/** youtube.com path prefixes whose next segment is the video id. */
const ID_PATHS = new Set(["shorts", "embed", "live", "v", "e"]);

function asId(s: string | null | undefined): string | null {
  return s && ID_RE.test(s) && !RESERVED.has(s) ? s : null;
}

function hostKind(hostname: string): "short" | "main" | "nocookie" | null {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (h === "youtu.be" || h === "www.youtu.be") return "short";
  if (h === "youtube.com" || h.endsWith(".youtube.com")) return "main"; // www., m., music.
  if (h === "youtube-nocookie.com" || h.endsWith(".youtube-nocookie.com")) return "nocookie";
  return null;
}

/** Extract the 11-char video id from any common YouTube URL, or null. Only
 *  YouTube hosts count, and an id must be exactly 11 characters. */
export function parseYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const s = url.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim(); // zero-width chars
  if (!s) return null;
  if (ID_RE.test(s)) return s; // a bare id
  const direct = idFromUrl(s);
  if (direct) return direct;

  // Pasted embed code (<iframe src="…">), or a link inside other text or
  // punctuation ("Video: https://youtu.be/…", "(https://…).").
  const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(s)?.[1];
  for (const token of [src, ...s.split(/\s+/)]) {
    if (!token) continue;
    const id = idFromUrl(token.replace(/^[<(["']+/, "").replace(/[>)\]"'.,;:!?]+$/, ""));
    if (id) return id;
  }
  return null;
}

/** The video id in a single YouTube URL (scheme optional), or null. */
function idFromUrl(s: string): string | null {
  let u: URL;
  try {
    // Scheme-less pastes: "youtu.be/…", "www.youtube.com/…", "//youtube.com/…".
    u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const kind = hostKind(u.hostname);
  if (!kind) return null;

  const seg = u.pathname.split("/").filter(Boolean);
  const head = seg[0]?.toLowerCase();
  if (kind === "short") return seg.length === 1 ? asId(seg[0]) : null; // youtu.be/ID
  if (kind === "nocookie") return seg.length === 2 && head === "embed" ? asId(seg[1]) : null;
  if (head === "watch" && seg.length === 1) return asId(u.searchParams.get("v")); // watch?…&v=ID
  if (seg.length === 2 && head && ID_PATHS.has(head)) return asId(seg[1]); // shorts|embed|live|v|e/ID
  return null;
}

/**
 * The video an exercise actually shows: the exercise's own override
 * (media_url, "use a different video for this client") wins over the linked
 * library entry's video. One rule for the editor, the client view and the PDF.
 */
export function effectiveVideoId(
  overrideUrl: string | null | undefined,
  libraryUrl: string | null | undefined,
): string | null {
  return parseYouTubeId(overrideUrl) ?? parseYouTubeId(libraryUrl);
}

/** A Shorts link. The word in the address is the only sign that a video is vertical. */
const SHORTS_RE = /youtube\.com\/shorts\/[\w-]{11}(?![\w-])/i;

/** The video an exercise shows, and whether it is a vertical one (a Shorts link). */
export function effectiveVideo(
  overrideUrl: string | null | undefined,
  libraryUrl: string | null | undefined,
): { id: string; vertical: boolean } | null {
  for (const url of [overrideUrl, libraryUrl]) {
    const id = parseYouTubeId(url);
    if (id) return { id, vertical: SHORTS_RE.test(url ?? "") };
  }
  return null;
}

/** Canonical URL to store (or null if the input isn't a YouTube link). A Shorts link stays one. */
export function normalizeYouTubeUrl(input: string): string | null {
  const id = parseYouTubeId(input);
  if (!id) return null;
  return SHORTS_RE.test(input) ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
}

/** The video's page on YouTube, for "Open in YouTube". */
export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** Privacy-friendly embed URL. */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}`;
}

/**
 * The player URL once the viewer tapped play: autoplay (the tap was the
 * gesture), no related videos from other channels, and `playsinline=1` so an
 * iPhone plays it IN the page instead of jumping to fullscreen.
 */
export function youtubePlayerUrl(id: string): string {
  return `${youtubeEmbedUrl(id)}?autoplay=1&playsinline=1&rel=0`;
}

/**
 * The workout deck's ONE player: created once per visit, then given one video
 * after the other over the IFrame API (`enablejsapi`, `origin`), because a new
 * iframe per exercise starts slowly and flashes black. It never starts by
 * itself: the client's tap does (linkYouTubePlayer). Muted, so it leaves their
 * music alone and iOS lets the page start it, and inline. YouTube's own control
 * bar stays: nothing of ours is ever drawn over it. `origin` is the page's own
 * origin, never a path.
 */
export function youtubeDeckUrl(id: string, origin: string): string {
  return `${youtubeEmbedUrl(id)}?autoplay=0&mute=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(origin)}`;
}

/** The origin the nocookie player posts from, and the only one we post to. */
export const YOUTUBE_PLAYER_ORIGIN = "https://www.youtube-nocookie.com";

/** What one message from the player tells us; every field is optional. */
export type YouTubePlayerUpdate = {
  /** The player answered our "listening" handshake: commands now reach it. */
  ready?: boolean;
  /** -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  playerState?: number;
  /** The video the player is on right now. */
  videoId?: string;
  /** Seconds. */
  currentTime?: number;
  duration?: number;
  /** The player's own muted flag (the viewer may have turned the sound on). */
  muted?: boolean;
  /** The video can't play here: removed, private, or not allowed in other sites (2, 5, 100, 101, 150, 153). */
  error?: number;
  /** The browser refused to start it (Low Power Mode). */
  autoplayBlocked?: boolean;
};

/** Player events we read. Any of them means the player handles commands. */
const PLAYER_EVENTS = new Set([
  "initialDelivery",
  "onReady",
  "infoDelivery",
  "onStateChange",
  "onVolumeChange",
  "onError",
  "onAutoplayBlocked",
]);

/**
 * Reads one IFrame API ("widget") message from the player. YouTube posts JSON
 * strings: {"event":"initialDelivery","info":{…}} and {"event":"onReady"} once
 * it hears us, then {"event":"infoDelivery","info":{…}} with only the CHANGED
 * fields (e.g. {"playerState":1,"currentTime":…,"videoData":{"video_id":…}}),
 * and the events we subscribed to ({"event":"onError","info":150}). Anything
 * else (non-JSON, other events, odd shapes) gives null. Check the message's
 * origin and source BEFORE calling this.
 */
export function parseYouTubeMessage(data: unknown): YouTubePlayerUpdate | null {
  let msg: unknown = data;
  if (typeof data === "string") {
    try {
      msg = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== "object") return null;
  const { event, info } = msg as { event?: unknown; info?: unknown };
  if (typeof event !== "string" || !PLAYER_EVENTS.has(event)) return null;

  const update: YouTubePlayerUpdate = { ready: true };
  if (event === "onAutoplayBlocked") update.autoplayBlocked = true;
  if (event === "onStateChange" && typeof info === "number") update.playerState = info;
  if (event === "onError") update.error = typeof info === "number" ? info : 5;
  if (info && typeof info === "object") {
    const { muted, playerState, currentTime, duration, videoData } = info as Record<string, unknown>;
    const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    if (typeof muted === "boolean") update.muted = muted;
    if (finite(playerState)) update.playerState = playerState;
    if (finite(currentTime)) update.currentTime = currentTime;
    if (finite(duration)) update.duration = duration;
    const id = videoData && typeof videoData === "object" ? (videoData as { video_id?: unknown }).video_id : null;
    if (typeof id === "string" && id) update.videoId = id;
  }
  return update;
}

/** Our id in the widget protocol (each iframe is its own window, so one id is enough). */
const WIDGET_ID = 1;
const LISTEN_EVERY_MS = 250;
const LISTEN_TRIES = 120; // keep knocking for ~30 s on a slow connection
/** Back to the start this close to the end, so YouTube's end screen never shows. */
const LOOP_BEFORE_END_S = 0.4;

/** A live link to the deck's player iframe (see linkYouTubePlayer). */
export type YouTubePlayerLink = {
  /** The client tapped: this video plays, without sound. */
  start(id: string): void;
  /** Silent and still, whatever it was doing or about to do. */
  stop(): void;
  disconnect(): void;
};

/**
 * Talks to a nocookie player iframe (loaded with enablejsapi=1&origin=…) over
 * the IFrame API's postMessage protocol, without YouTube's script: it knocks
 * with {"event":"listening"} until the player answers, then the player posts
 * its state and accepts {"event":"command","func":…}. Only messages from the
 * nocookie origin AND this iframe's window count. A start asked before the
 * player listens is kept and sent once it does, unless it was stopped meanwhile.
 *
 * It plays between start() and stop() and at no other time: a video that was
 * still loading when it was stopped is paused the moment it begins. Every
 * start is without sound, also when the viewer turned it on for the one before.
 * Looping is ours: `loop=1` knows only the first video, so the video goes back
 * to its start just before it ends. A start the browser refuses is the
 * caller's to show. `win` is injectable for tests.
 */
export function linkYouTubePlayer(
  iframe: HTMLIFrameElement,
  onUpdate: (update: YouTubePlayerUpdate) => void,
  win: Window = window,
): YouTubePlayerLink {
  let ready = false;
  let wanted: string | null = null; // what the client asked for; null = nothing plays
  let current: string | null = null; // the video in the player
  let state = -1;
  let duration = 0;
  let rewound = false; // sent back to the start, not yet reported there
  let timer: number | undefined; // win.setInterval's id
  let tries = 0;

  const post = (message: Record<string, unknown>) =>
    iframe.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: WIDGET_ID, channel: "widget" }),
      YOUTUBE_PLAYER_ORIGIN,
    );
  const command = (func: string, args: unknown[] = []) => post({ event: "command", func, args });
  const play = (id: string) => {
    command("mute");
    if (id === current) return command("playVideo");
    current = id;
    duration = 0;
    rewound = false;
    command("loadVideoById", [id]);
  };
  const quiet = () => {
    command("pauseVideo");
    command("mute");
  };
  const stopKnocking = () => {
    if (timer !== undefined) win.clearInterval(timer);
    timer = undefined;
  };
  const listen = () => {
    stopKnocking();
    tries = 0;
    post({ event: "listening" });
    timer = win.setInterval(() => {
      if (ready || ++tries > LISTEN_TRIES) return stopKnocking();
      post({ event: "listening" });
    }, LISTEN_EVERY_MS);
  };
  // A (re)loaded player is a new player: knock again.
  const onLoad = () => {
    ready = false;
    current = null;
    listen();
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== YOUTUBE_PLAYER_ORIGIN || !iframe.contentWindow || e.source !== iframe.contentWindow) return;
    const update = parseYouTubeMessage(e.data);
    if (!update) return;
    if (!ready) {
      ready = true;
      stopKnocking();
      current = update.videoId ?? null;
      // Events are opt-in; these two say what the state alone does not.
      command("addEventListener", ["onAutoplayBlocked"]);
      command("addEventListener", ["onError"]);
      if (wanted !== null) play(wanted);
    }
    if (update.playerState !== undefined) state = update.playerState;
    if (update.duration !== undefined) duration = update.duration;

    if (wanted === null) {
      // It was still loading when it was stopped, or a headset's button started it.
      if (update.playerState === 1) quiet();
    } else if (update.playerState === 0) {
      command("seekTo", [0, true]);
      command("playVideo");
    } else if (update.currentTime !== undefined && duration > 1) {
      if (update.currentTime < duration / 2) rewound = false;
      else if (!rewound && state === 1 && duration - update.currentTime < LOOP_BEFORE_END_S) {
        rewound = true;
        command("seekTo", [0, true]);
      }
    }
    onUpdate(update);
  };

  win.addEventListener("message", onMessage);
  iframe.addEventListener("load", onLoad);
  // Already on YouTube's page (cross-origin, so no contentDocument)? Knock now.
  // While it is still the initial about:blank, wait for "load": posting to a
  // window of another origin only logs console errors.
  if (iframe.contentDocument === null) listen();

  return {
    start(id) {
      wanted = id;
      if (ready) play(id);
    },
    stop() {
      wanted = null;
      if (ready) quiet();
    },
    disconnect() {
      stopKnocking();
      win.removeEventListener("message", onMessage);
      iframe.removeEventListener("load", onLoad);
    },
  };
}

/** Thumbnail used for the click-to-load facade. */
export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** The small 16:9 list thumbnail (mqdefault is 320×180, no black bars). */
export function youtubeListThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

/**
 * The link a client gets when an exercise's override is NOT a playable
 * YouTube video: a plain http(s) URL (e.g. Vimeo, or a legacy "demo video or
 * image" link) shown as a "Watch demo" link — but only when no YouTube video
 * plays for the exercise at all (an override or library video wins). Shared
 * by the client view and the editor so both describe the same outcome. The
 * PDF only shows playable videos.
 */
export function externalVideoUrl(
  overrideUrl: string | null | undefined,
  libraryUrl: string | null | undefined,
): string | null {
  if (effectiveVideoId(overrideUrl, libraryUrl)) return null;
  const override = overrideUrl?.trim();
  if (!override || /\s/.test(override)) return null;
  try {
    const u = new URL(override);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname ? override : null;
  } catch {
    return null;
  }
}
