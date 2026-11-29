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

/** Canonical watch URL to store (or null if the input isn't a YouTube link). */
export function normalizeYouTubeUrl(input: string): string | null {
  const id = parseYouTubeId(input);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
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
 * The player in "muted-loop" mode (the programme list and the workout): the
 * same tap-to-play URL, plus muted autoplay (iOS allows autoplay in an iframe
 * only when muted, so the first tap plays without a second tap on YouTube's own
 * button), no YouTube control bar (`controls=0`: our Pause / Sound row sits
 * BELOW the player, never over it), an endless loop of the one video (`loop`
 * needs `playlist=<id>`), and the IFrame API over postMessage (`enablejsapi`,
 * `origin`) for that row. `origin` is the page's own origin, never a path.
 */
export function youtubeMutedLoopUrl(id: string, origin: string): string {
  return `${youtubePlayerUrl(id)}&mute=1&controls=0&loop=1&playlist=${id}&enablejsapi=1&origin=${encodeURIComponent(origin)}`;
}

/** The origin the nocookie player posts from, and the only one we post to. */
export const YOUTUBE_PLAYER_ORIGIN = "https://www.youtube-nocookie.com";

/** What one message from the player tells us; every field is optional. */
export type YouTubePlayerUpdate = {
  /** The player answered our "listening" handshake: commands now reach it. */
  ready?: boolean;
  /** The player's own muted flag. Careful: after a REFUSED unmute it still
   *  says false (with the video paused); the refusal is `autoplayBlocked`. */
  muted?: boolean;
  /** -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  playerState?: number;
  /** The browser refused playback with sound (no gesture it accepts). */
  autoplayBlocked?: boolean;
};

/** Player events we read. Any of them means the player handles commands. */
const PLAYER_EVENTS = new Set([
  "initialDelivery",
  "onReady",
  "infoDelivery",
  "onStateChange",
  "onVolumeChange",
  "onAutoplayBlocked",
]);

/**
 * Reads one IFrame API ("widget") message from the player. YouTube posts JSON
 * strings: {"event":"initialDelivery","info":{…}} and {"event":"onReady"} once
 * it hears us, then {"event":"infoDelivery","info":{…}} with only the CHANGED
 * fields (e.g. {"muted":true,"volume":100}, {"playerState":1,"currentTime":…}),
 * and the events we subscribed to ({"event":"onAutoplayBlocked"}). Anything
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
  if (info && typeof info === "object") {
    const { muted, playerState } = info as { muted?: unknown; playerState?: unknown };
    if (typeof muted === "boolean") update.muted = muted;
    if (typeof playerState === "number" && Number.isFinite(playerState)) update.playerState = playerState;
  }
  return update;
}

/** What the muted-loop row shows: the sound and the play state the player last reported. */
export type YouTubeLoopState = { muted: boolean; playing: boolean };

/** Before the player reports anything: it autoplays muted. */
export const YOUTUBE_LOOP_START: YouTubeLoopState = { muted: true, playing: true };

/**
 * Folds one player update into the row's state. playerState 1 (playing),
 * 3 (buffering) and 0 (ended: loop=1 restarts it by itself) count as playing,
 * 2 as paused; -1 (unstarted) and 5 (cued) say nothing, since the player
 * passes through them while it starts or loops. A refusal while muted means
 * even muted autoplay was blocked (e.g. Low Power Mode), so the video stands
 * still; a refusal after "Sound on" is not a pause: linkYouTubePlayer falls
 * back to muted playback and the player's next reports say so.
 */
export function reduceYouTubeLoop(state: YouTubeLoopState, update: YouTubePlayerUpdate): YouTubeLoopState {
  const muted = typeof update.muted === "boolean" ? update.muted : state.muted;
  let playing = state.playing;
  if (update.playerState === 1 || update.playerState === 3 || update.playerState === 0) playing = true;
  else if (update.playerState === 2) playing = false;
  if (update.autoplayBlocked && muted) playing = false;
  return muted === state.muted && playing === state.playing ? state : { muted, playing };
}

/** Our id in the widget protocol (each iframe is its own window, so one id is enough). */
const WIDGET_ID = 1;
const LISTEN_EVERY_MS = 250;
const LISTEN_TRIES = 120; // keep knocking for ~30 s on a slow connection

/** A live link to one muted-loop player iframe (see linkYouTubePlayer). */
export type YouTubePlayerLink = {
  /** Mute, or turn the sound on (unMute + full volume + play). Sent now if the
   *  player listens, otherwise the latest choice is sent once it does. */
  setMuted(muted: boolean): void;
  /** Play or pause (playVideo / pauseVideo). Queued like setMuted: the latest
   *  choice is sent once the player listens (a later "Sound on" also plays). */
  setPlaying(playing: boolean): void;
  disconnect(): void;
};

/**
 * Talks to a nocookie player iframe (loaded with enablejsapi=1&origin=…) over
 * the IFrame API's postMessage protocol, without YouTube's script: it knocks
 * with {"event":"listening"} until the player answers, then the player posts
 * its state (muted, playerState) and accepts {"event":"command","func":…}.
 * Only messages from the nocookie origin AND this iframe's window count.
 *
 * Sound on = unMute + setVolume 100 + playVideo. If the browser refuses it
 * (iOS without a gesture it accepts: the video pauses, the player still says
 * muted:false and fires onAutoplayBlocked), we go back to muted playback once
 * (mute + playVideo, always allowed), so the video keeps looping and the
 * player's muted:true report turns the button back to "Sound on".
 * Play / pause = playVideo / pauseVideo; a pause made before the player
 * listens is sent after any pending sound choice, so "Sound on, then Pause"
 * ends paused with sound, while "Pause, then Sound on" plays (sound on plays).
 * `win` is injectable for tests.
 */
export function linkYouTubePlayer(
  iframe: HTMLIFrameElement,
  onUpdate: (update: YouTubePlayerUpdate) => void,
  win: Window = window,
): YouTubePlayerLink {
  let ready = false;
  let pending: boolean | null = null; // the viewer's latest sound choice, not yet sent
  let pendingPlay: boolean | null = null; // the viewer's latest play / pause, not yet sent
  let soundAsked = false; // sound on was sent and not yet refused or muted again
  let timer: number | undefined; // win.setInterval's id
  let tries = 0;

  const post = (message: Record<string, unknown>) =>
    iframe.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: WIDGET_ID, channel: "widget" }),
      YOUTUBE_PLAYER_ORIGIN,
    );
  const command = (func: string, args: unknown[] = []) => post({ event: "command", func, args });
  const apply = (muted: boolean) => {
    soundAsked = !muted;
    if (muted) return command("mute");
    command("unMute");
    command("setVolume", [100]);
    // A refused unmute pauses the video: playVideo either keeps it playing
    // with sound or makes the player report onAutoplayBlocked.
    command("playVideo");
  };
  const applyPlay = (playing: boolean) => command(playing ? "playVideo" : "pauseVideo");
  const stop = () => {
    if (timer !== undefined) win.clearInterval(timer);
    timer = undefined;
  };
  const listen = () => {
    stop();
    tries = 0;
    post({ event: "listening" });
    timer = win.setInterval(() => {
      if (ready || ++tries > LISTEN_TRIES) return stop();
      post({ event: "listening" });
    }, LISTEN_EVERY_MS);
  };
  // A (re)loaded player is a new player: knock again.
  const onLoad = () => {
    ready = false;
    listen();
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== YOUTUBE_PLAYER_ORIGIN || !iframe.contentWindow || e.source !== iframe.contentWindow) return;
    const update = parseYouTubeMessage(e.data);
    if (!update) return;
    if (!ready) {
      ready = true;
      stop();
      // Events are opt-in; the refusal is the one the muted flag does not show.
      command("addEventListener", ["onAutoplayBlocked"]);
      if (pending !== null) apply(pending);
      if (pendingPlay !== null) applyPlay(pendingPlay);
      pending = null;
      pendingPlay = null;
    }
    if (update.autoplayBlocked && soundAsked) {
      soundAsked = false; // once: never loop if even muted playback is blocked
      command("mute");
      command("playVideo");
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
    setMuted(muted) {
      if (ready) return apply(muted);
      pending = muted;
      if (!muted) pendingPlay = null; // sound on plays: an earlier pause is overridden
    },
    setPlaying(playing) {
      if (ready) applyPlay(playing);
      else pendingPlay = playing;
    },
    disconnect() {
      stop();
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
