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

/** True for a playable-looking video id: exactly 11 id characters, not a reserved word. */
export function isYouTubeId(id: string | null | undefined): id is string {
  return asId(id) !== null;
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
  const s = url.replace(/[​-‍⁠﻿]/g, "").trim(); // zero-width chars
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

/** The video's own page on YouTube. */
export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** Canonical watch URL to store (or null if the input isn't a YouTube link). */
export function normalizeYouTubeUrl(input: string): string | null {
  const id = parseYouTubeId(input);
  return id ? youtubeWatchUrl(id) : null;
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
 * The player in "muted-loop" mode (the programme list and the workout): it is
 * mounted as soon as a row opens, with no tap of its own, so it autoplays
 * MUTED (`mute=1`: iOS allows autoplay in an iframe only when muted, and the
 * iframe allows autoplay), inline (`playsinline=1`), with YouTube's own
 * controls (`controls=1`: fullscreen, sound and seeking come from YouTube), an
 * endless loop of the one video (`loop` needs `playlist=<id>`) and the IFrame
 * API over postMessage (`enablejsapi`, `origin`) so the page can pause it
 * (see createYouTubeLoopCoordinator). `origin` is the page's own origin, never
 * a path.
 */
export function youtubeMutedLoopUrl(id: string, origin: string): string {
  return `${youtubePlayerUrl(id)}&mute=1&controls=1&loop=1&playlist=${id}&enablejsapi=1&origin=${encodeURIComponent(origin)}`;
}

/** The origin the nocookie player posts from, and the only one we post to. */
export const YOUTUBE_PLAYER_ORIGIN = "https://www.youtube-nocookie.com";

/** What one message from the player tells us; every field is optional. */
export type YouTubePlayerUpdate = {
  /** The player answered our "listening" handshake: commands now reach it. */
  ready?: boolean;
  /** -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  playerState?: number;
  /** The IFrame API's onError: the video cannot play here (2 bad id, 5 HTML5
   *  player error, 100 removed or private, 101 / 150 embedding not allowed,
   *  153 no Referer). Any code counts; 0 when the player sent none. */
  error?: number;
};

/** Player events we read. Any of them means the player handles commands. */
const PLAYER_EVENTS = new Set(["initialDelivery", "onReady", "infoDelivery", "onStateChange", "onError"]);

/**
 * Reads one IFrame API ("widget") message from the player. YouTube posts JSON
 * strings: {"event":"initialDelivery","info":{…}} and {"event":"onReady"} once
 * it hears us, then {"event":"infoDelivery","info":{…}} with only the CHANGED
 * fields (e.g. {"playerState":1,"currentTime":…}), and the events we
 * subscribed to ({"event":"onError","info":150}). Anything else (non-JSON,
 * other events, odd shapes) gives null. Check the message's origin and source
 * BEFORE calling this.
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
  if (event === "onError") {
    const code = typeof info === "number" ? info : typeof info === "string" ? Number(info) : NaN;
    update.error = Number.isFinite(code) ? code : 0;
    return update;
  }
  if (event === "onStateChange" && typeof info === "number") update.playerState = info;
  if (info && typeof info === "object") {
    const { playerState } = info as { playerState?: unknown };
    if (typeof playerState === "number" && Number.isFinite(playerState)) update.playerState = playerState;
  }
  return update;
}

/** Our id in the widget protocol (each iframe is its own window, so one id is enough). */
const WIDGET_ID = 1;
const LISTEN_EVERY_MS = 250;
const LISTEN_TRIES = 120; // keep knocking for ~30 s on a slow connection

/** A live link to one muted-loop player iframe (see linkYouTubePlayer). */
export type YouTubePlayerLink = {
  /** Play or pause (playVideo / pauseVideo). Sent now if the player listens,
   *  otherwise the latest choice is sent once it does. */
  setPlaying(playing: boolean): void;
  disconnect(): void;
};

/**
 * Talks to a nocookie player iframe (loaded with enablejsapi=1&origin=…) over
 * the IFrame API's postMessage protocol, without YouTube's script: it knocks
 * with {"event":"listening"} until the player answers, then subscribes to
 * onError, and the player posts its state (playerState) and accepts
 * {"event":"command","func":…}. Only messages from the nocookie origin AND
 * this iframe's window count. Play / pause = playVideo / pauseVideo; one made
 * before the player listens is sent (latest only) once it does. `win` is
 * injectable for tests.
 */
export function linkYouTubePlayer(
  iframe: HTMLIFrameElement,
  onUpdate: (update: YouTubePlayerUpdate) => void,
  win: Window = window,
): YouTubePlayerLink {
  let ready = false;
  let pendingPlay: boolean | null = null; // the latest play / pause, not yet sent
  let timer: number | undefined; // win.setInterval's id
  let tries = 0;

  const post = (message: Record<string, unknown>) =>
    iframe.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: WIDGET_ID, channel: "widget" }),
      YOUTUBE_PLAYER_ORIGIN,
    );
  const command = (func: string, args: unknown[] = []) => post({ event: "command", func, args });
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
      // Events are opt-in (playerState comes with every infoDelivery anyway).
      command("addEventListener", ["onError"]);
      if (pendingPlay !== null) applyPlay(pendingPlay);
      pendingPlay = null;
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

/**
 * A report that contradicts our last play / pause within this long after it
 * reached the player was most likely posted before the command landed (or is
 * the URL's own autoplay starting): we ask again once instead of reading it as
 * the viewer's tap on YouTube's controls.
 */
export const YOUTUBE_LOOP_GRACE_MS = 1000;

/** The URL's own autoplay starts within this long after the player is ready. */
export const YOUTUBE_LOOP_AUTOPLAY_MS = 5000;

/** One registered muted-loop player (see createYouTubeLoopCoordinator). */
export type YouTubeLoopHandle = {
  /** The share of its 16:9 box on screen, 0 to 1 (IntersectionObserver). */
  setVisibility(ratio: number): void;
  /** One update from its postMessage link (playerState is what counts). */
  report(update: YouTubePlayerUpdate): void;
  unregister(): void;
};

export type YouTubeLoopCoordinator = {
  /** A player mounted (its row opened). `command` plays (true) or pauses it. */
  register(command: (play: boolean) => void): YouTubeLoopHandle;
  /** document.visibilityState: nothing plays while the page is hidden. */
  setPageVisible(visible: boolean): void;
};

type LoopPlayer = {
  /** Open order; the viewer's own play on YouTube's controls moves it to the front. */
  seq: number;
  /** 0 off screen, 1 on screen but under half, 2 at least half on screen. */
  zone: 0 | 1 | 2;
  /** What we last asked for (the URL's autoplay=1 counts as asking to play). */
  want: boolean;
  /** The viewer's own play / pause on YouTube's controls. It holds until the
   *  player crosses a visibility line (zone change) or another row opens. */
  hold: "play" | "pause" | null;
  /** When `want` was last asked. */
  sentAt: number;
  /** The player's first report (our commands reach it from then on). */
  readyAt: number | null;
  /** It has reported playing at least once. */
  played: boolean;
  /** The current `want` was already asked again once. */
  resent: boolean;
  command: (play: boolean) => void;
};

const zoneOf = (ratio: number): 0 | 1 | 2 => (ratio >= 0.5 ? 2 : ratio > 0 ? 1 : 0);

/**
 * "One video at a time" for the muted-loop players of a page (pure: the
 * caller wires IntersectionObserver, visibilitychange and the postMessage
 * link; `now` is injectable for tests).
 *
 * The rule: while the page is visible, the player that is at least half on
 * screen and was opened most recently plays; every other one is paused. Each
 * player autoplays from its URL, so a new one counts as "asked to play" and is
 * only told to pause when the rule says so. Commands go out only when a
 * player's wanted state changes, so the coordinator never repeats itself.
 *
 * The viewer's own taps on YouTube's controls (read from the player's state
 * reports: a pause or a play we did not ask for) are not fought:
 * - a pause holds while the player stays where it is; scrolling it under half
 *   (or off screen) and back resumes it, a hidden page does not;
 * - a play makes that player the one that plays (the others pause), even if it
 *   is under half on screen, until it crosses a visibility line;
 * - opening another row wins over an earlier play.
 * A report that contradicts our last command within YOUTUBE_LOOP_GRACE_MS is
 * not the viewer: the command is sent again (once). Nor is the very first
 * "playing" within YOUTUBE_LOOP_AUTOPLAY_MS of the player being ready while we
 * want it paused (the URL's autoplay starting after our pause): it is paused.
 */
export function createYouTubeLoopCoordinator(now: () => number = () => Date.now()): YouTubeLoopCoordinator {
  const players = new Set<LoopPlayer>();
  let seq = 0;
  let pageVisible = true;

  const ask = (p: LoopPlayer, play: boolean) => {
    p.want = play;
    p.sentAt = now();
    p.resent = false;
    p.command(play);
  };
  const dropPlayHolds = (except?: LoopPlayer) => {
    for (const q of players) if (q !== except && q.hold === "play") q.hold = null;
  };
  const decide = () => {
    let active: LoopPlayer | null = null;
    if (pageVisible) {
      for (const p of players) {
        if (p.hold === "play") {
          active = p;
          break;
        }
        if (p.zone === 2 && (!active || p.seq > active.seq)) active = p;
      }
    }
    const play = active && active.hold !== "pause" ? active : null;
    // Pauses first, so two videos never play at once, even for a moment.
    for (const p of players) if (p !== play && p.want) ask(p, false);
    if (play && !play.want) ask(play, true);
  };

  return {
    register(command) {
      const p: LoopPlayer = {
        seq: ++seq,
        zone: 2, // assumed until its first visibility report (and without IntersectionObserver)
        want: true,
        hold: null,
        sentAt: now(),
        readyAt: null,
        played: false,
        resent: false,
        command,
      };
      dropPlayHolds();
      players.add(p);
      decide();
      return {
        setVisibility(ratio) {
          const zone = zoneOf(ratio);
          if (!players.has(p) || zone === p.zone) return;
          p.zone = zone;
          p.hold = null;
          decide();
        },
        report(update) {
          if (!players.has(p)) return;
          const t = now();
          if (p.readyAt === null) p.readyAt = t;
          const state = update.playerState;
          if (state !== 1 && state !== 2) return; // buffering, ended (loops), cued, unstarted: no news
          const playing = state === 1;
          const firstPlay = playing && !p.played;
          if (playing) p.played = true;
          if (playing === p.want) return;
          if (firstPlay && p.hold === null && t - p.readyAt < YOUTUBE_LOOP_AUTOPLAY_MS) {
            // The URL's autoplay started after we asked for a pause.
            p.sentAt = t;
            p.command(false);
            return;
          }
          if (!p.resent && t - Math.max(p.sentAt, p.readyAt) < YOUTUBE_LOOP_GRACE_MS) {
            p.resent = true;
            p.sentAt = t;
            p.command(p.want);
            return;
          }
          // The viewer's own tap on YouTube's controls.
          p.want = playing;
          p.hold = playing ? "play" : "pause";
          if (playing) {
            p.seq = ++seq;
            dropPlayHolds(p);
          }
          decide();
        },
        unregister() {
          if (players.delete(p)) decide();
        },
      };
    },
    setPageVisible(visible) {
      if (visible === pageVisible) return;
      pageVisible = visible;
      decide();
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
 * A loaded (or failed) mq / hq thumbnail that shows no picture: broken
 * (naturalWidth 0) or YouTube's 120×90 grey "no thumbnail" placeholder, which
 * it serves for a removed or unknown video instead of an error.
 */
export function isMissingYouTubeThumb(naturalWidth: number): boolean {
  return naturalWidth <= 120;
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
