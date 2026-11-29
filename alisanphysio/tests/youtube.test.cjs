/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseYouTubeId, normalizeYouTubeUrl } = require("../src/lib/youtube.ts");

const V = "dQw4w9WgXcQ";

test("parses every URL form present in the live library (shorts, youtu.be ?si=, watch?v=)", () => {
  assert.equal(parseYouTubeId("https://youtube.com/shorts/FkEwrtyb4sc?si=kkNhTqbXVxTHkpl_"), "FkEwrtyb4sc");
  assert.equal(parseYouTubeId("https://youtube.com/shorts/i98CD_LVYj4?si=l4a-Bri9yWoXqQ6Y"), "i98CD_LVYj4");
  assert.equal(parseYouTubeId("https://youtu.be/SCVCLChPQFY?si=r2Yw2QMmYoNKHgrD"), "SCVCLChPQFY");
  assert.equal(parseYouTubeId(`https://youtu.be/${V}?si=AbC&t=12`), V);
  assert.equal(parseYouTubeId(`https://youtu.be/${V}?feature=shared`), V);
  assert.equal(parseYouTubeId(`https://www.youtube.com/watch?v=${V}`), V);
});

test("accepts the other forms people paste", () => {
  for (const u of [
    `https://www.youtube.com/watch?v=${V}&list=PLx&index=2`,
    `https://www.youtube.com/watch?feature=share&v=${V}`,
    `https://www.youtube.com/watch?v=${V}#t=30`,
    `https://m.youtube.com/watch?v=${V}`,
    `https://music.youtube.com/watch?v=${V}&si=abc`,
    `https://m.youtube.com/shorts/${V}?feature=share`,
    `https://www.youtube.com/shorts/${V}/`,
    `https://www.youtube.com/live/${V}?si=abcDEF`,
    `https://www.youtube.com/embed/${V}?start=30`,
    `https://www.youtube-nocookie.com/embed/${V}`,
    `https://www.youtube.com/v/${V}`,
    `youtube.com/watch?v=${V}`,
    `www.youtube.com/watch?v=${V}`,
    `youtu.be/${V}`,
    `//www.youtube.com/watch?v=${V}`,
    `HTTPS://WWW.YOUTUBE.COM/watch?v=${V}`,
    `https://YOUTU.BE/${V}`,
    `https://www.youtube.com:443/watch?v=${V}`,
    `  https://youtu.be/${V}/\n`,
    V,
  ]) assert.equal(parseYouTubeId(u), V, u);
});

test("ids starting with - or _ survive in every position", () => {
  assert.equal(parseYouTubeId("https://youtu.be/-7rtg9INTe8?si=x"), "-7rtg9INTe8");
  assert.equal(parseYouTubeId("https://www.youtube.com/watch?v=__AsD5K0i3Y"), "__AsD5K0i3Y");
  assert.equal(parseYouTubeId("https://youtube.com/shorts/-7rtg9INTe8"), "-7rtg9INTe8");
  assert.equal(parseYouTubeId("-7rtg9INTe8"), "-7rtg9INTe8");
  assert.equal(parseYouTubeId("__AsD5K0i3Y"), "__AsD5K0i3Y");
});

test("rejects over-long / short ids instead of truncating them", () => {
  for (const u of [
    "https://youtu.be/abcdefghijklmnop",
    "youtu.be/abcdefghijklmnop",
    "https://www.youtube.com/watch?v=abcdefghijklmnop",
    "https://youtube.com/shorts/abcdefghijklmnop?si=x",
    "https://www.youtube.com/watch?v=abc",
    "dQw4w9WgXc",
    "dQw4w9WgXcQQ",
  ]) assert.equal(parseYouTubeId(u), null, u);
});

test("rejects non-YouTube hosts that merely contain a YouTube URL", () => {
  for (const u of [
    "https://evil.example/?u=youtube.com/watch?v=XXXXXXXXXXX",
    "https://evil.example/youtube.com/watch?v=XXXXXXXXXXX",
    "https://evil.example/youtu.be/XXXXXXXXXXX",
    `https://notyoutube.com/watch?v=${V}`,
    `https://notyoutu.be/${V}`,
    `https://youtube.com.evil.example/watch?v=${V}`,
    `https://youtube.com@evil.example/watch?v=${V}`,
    `javascript:alert(1)//youtube.com/watch?v=${V}`,
    "https://vimeo.com/123456789",
  ]) assert.equal(parseYouTubeId(u), null, u);
  assert.equal(normalizeYouTubeUrl("https://evil.example/?u=youtube.com/watch?v=XXXXXXXXXXX"), null);
});

test("rejects YouTube pages that are not a single video", () => {
  for (const u of [
    "https://www.youtube.com/embed/videoseries?list=PLx",
    "https://www.youtube.com/embed/live_stream?channel=UCx",
    "https://www.youtube.com/playlist?list=PLx",
    "https://www.youtube.com/watch?list=PLx",
    "https://www.youtube.com/@AlisanPhysio",
    "https://youtu.be/",
  ]) assert.equal(parseYouTubeId(u), null, u);
  for (const u of [null, undefined, "", "   "]) assert.equal(parseYouTubeId(u), null);
});

test("finds the link in pasted embed code, surrounding text and punctuation", () => {
  for (const u of [
    `<iframe width="560" height="315" src="https://www.youtube.com/embed/${V}?si=abc" title="YouTube video player" allowfullscreen></iframe>`,
    `Video: https://youtu.be/${V}`,
    `(https://youtu.be/${V})`,
    `https://youtu.be/${V}.`,
    `"https://www.youtube.com/watch?v=${V}",`,
    `<https://youtube.com/shorts/${V}?si=x>`,
    `\u200Bhttps://youtu.be/${V}\u200B`,
  ]) assert.equal(parseYouTubeId(u), V, u);
});

test("ordinary words are never mistaken for a video id", () => {
  // "comfortably" is 11 letters; only a bare id on its own counts.
  for (const u of ["move comfortably", "see notes: comfortably done", `Video: https://evil.example/watch?v=${V}`])
    assert.equal(parseYouTubeId(u), null, u);
});

test("externalVideoUrl: a non-YouTube http(s) override is a link only when nothing plays", () => {
  const { externalVideoUrl } = require("../src/lib/youtube.ts");
  const VIMEO = "https://vimeo.com/123456";
  assert.equal(externalVideoUrl(VIMEO, null), VIMEO);
  assert.equal(externalVideoUrl(`  ${VIMEO}  `, ""), VIMEO);
  assert.equal(externalVideoUrl("http://example.com/demo.mp4", "not a link"), "http://example.com/demo.mp4");
  // A playable video wins: the override itself, or the library video.
  assert.equal(externalVideoUrl(`https://youtu.be/${V}`, null), null);
  assert.equal(externalVideoUrl(VIMEO, `https://youtu.be/${V}`), null);
  // Not a web link: nothing for the client.
  for (const u of [null, undefined, "", "   ", "see notes", "javascript:alert(1)", "ftp://x.test/a", "https://", "https://a b.test"])
    assert.equal(externalVideoUrl(u, null), null, String(u));
});

test("muted-loop player: the tap-to-play URL plus muted autoplay, no control bar, loop of the one video and the IFrame API", () => {
  const { youtubeMutedLoopUrl, youtubePlayerUrl, youtubeListThumb } = require("../src/lib/youtube.ts");
  const url = youtubeMutedLoopUrl(V, "https://www.trainwithalisan.com");
  assert.ok(url.startsWith(`${youtubePlayerUrl(V)}&`), "keeps autoplay=1&playsinline=1&rel=0");
  const q = new URL(url).searchParams;
  assert.equal(q.get("autoplay"), "1");
  assert.equal(q.get("playsinline"), "1");
  assert.equal(q.get("rel"), "0");
  assert.equal(q.get("mute"), "1");
  assert.equal(q.get("controls"), "0", "our row below the player replaces YouTube's control bar");
  assert.equal(q.get("loop"), "1");
  assert.equal(q.get("playlist"), V, "loop needs the video as its own playlist");
  assert.equal(q.get("enablejsapi"), "1");
  assert.equal(q.get("origin"), "https://www.trainwithalisan.com", "origin only, never a path");
  assert.equal(new URL(url).hostname, "www.youtube-nocookie.com");
  assert.equal(new URL(url).pathname, `/embed/${V}`);
  assert.equal([...q.keys()].length, new Set(q.keys()).size, "no parameter twice");
  assert.equal(
    youtubeMutedLoopUrl(V, "http://localhost:3000"),
    `https://www.youtube-nocookie.com/embed/${V}?autoplay=1&playsinline=1&rel=0&mute=1&controls=0&loop=1&playlist=${V}&enablejsapi=1&origin=http%3A%2F%2Flocalhost%3A3000`,
  );
  assert.equal(youtubeListThumb(V), `https://i.ytimg.com/vi/${V}/mqdefault.jpg`);
});

test("default player URL is unchanged (admin editor, library): no controls=0, no API, not muted", () => {
  const { youtubePlayerUrl } = require("../src/lib/youtube.ts");
  assert.equal(youtubePlayerUrl(V), `https://www.youtube-nocookie.com/embed/${V}?autoplay=1&playsinline=1&rel=0`);
});

test("reduceYouTubeLoop: the row follows the player's muted flag and playerState", () => {
  const { reduceYouTubeLoop, YOUTUBE_LOOP_START, parseYouTubeMessage } = require("../src/lib/youtube.ts");
  const S = YOUTUBE_LOOP_START;
  assert.deepEqual(S, { muted: true, playing: true }, "before any report: playing muted");
  const st = (playerState, from = S) => reduceYouTubeLoop(from, { ready: true, playerState });
  const paused = { muted: true, playing: false };
  assert.deepEqual(st(2), paused, "2 paused");
  assert.deepEqual(st(1, paused), S, "1 playing");
  assert.deepEqual(st(3, paused), S, "3 buffering counts as playing");
  assert.deepEqual(st(0, paused), S, "0 ended: loop=1 restarts it by itself");
  for (const quiet of [-1, 5, undefined]) {
    assert.equal(st(quiet), S, `${quiet} says nothing (same object, no re-render)`);
    assert.equal(st(quiet, paused), paused);
  }
  assert.deepEqual(reduceYouTubeLoop(S, { ready: true, muted: false }), { muted: false, playing: true });
  assert.deepEqual(reduceYouTubeLoop({ muted: false, playing: false }, { ready: true, muted: true }), paused, "muting leaves a pause alone");
  const time = parseYouTubeMessage('{"event":"infoDelivery","info":{"currentTime":5.11}}');
  assert.equal(reduceYouTubeLoop(S, time), S, "time ticks change nothing");
  // A refusal while muted: even muted autoplay was blocked, the video stands still.
  assert.deepEqual(reduceYouTubeLoop(S, { ready: true, autoplayBlocked: true }), paused);
  // A refusal after "Sound on" is the link's fallback, not a pause: the
  // player's reports (paused, then muted + playing) drive the row.
  let s = { muted: false, playing: true };
  s = reduceYouTubeLoop(s, { ready: true, autoplayBlocked: true });
  assert.deepEqual(s, { muted: false, playing: true });
  s = reduceYouTubeLoop(s, { ready: true, playerState: 2 });
  s = reduceYouTubeLoop(s, { ready: true, muted: true });
  s = reduceYouTubeLoop(s, { ready: true, playerState: 1 });
  assert.deepEqual(s, S, "back to playing muted");
});

// Real messages the nocookie player posted in the WebKit / Chromium harness.
const MSG = {
  initial: '{"event":"initialDelivery","info":{"muted":true,"volume":100,"playerState":3,"currentTime":0},"channel":"widget","id":1}',
  ready: '{"event":"onReady","info":null,"channel":"widget","id":1}',
  muted: '{"event":"infoDelivery","info":{"muted":true,"volume":100},"channel":"widget","id":1}',
  unmuted: '{"event":"infoDelivery","info":{"muted":false,"volume":100},"channel":"widget","id":1}',
  paused: '{"event":"infoDelivery","info":{"playerState":2,"currentTime":3.566768,"duration":1344},"channel":"widget","id":1}',
  time: '{"event":"infoDelivery","info":{"currentTime":5.11},"channel":"widget","id":1}',
  blocked: '{"event":"onAutoplayBlocked","info":null,"channel":"widget","id":1}',
};

test("parseYouTubeMessage reads the player's muted flag, state, readiness and refusals", () => {
  const { parseYouTubeMessage } = require("../src/lib/youtube.ts");
  assert.deepEqual(parseYouTubeMessage(MSG.initial), { ready: true, muted: true, playerState: 3 });
  assert.deepEqual(parseYouTubeMessage(MSG.ready), { ready: true });
  assert.deepEqual(parseYouTubeMessage(MSG.muted), { ready: true, muted: true });
  assert.deepEqual(parseYouTubeMessage(MSG.unmuted), { ready: true, muted: false });
  assert.deepEqual(parseYouTubeMessage(MSG.paused), { ready: true, playerState: 2 });
  assert.deepEqual(parseYouTubeMessage(MSG.time), { ready: true }, "deltas without muted say nothing about it");
  assert.deepEqual(parseYouTubeMessage(MSG.blocked), { ready: true, autoplayBlocked: true });
  assert.deepEqual(parseYouTubeMessage('{"event":"onStateChange","info":1,"channel":"widget","id":1}'), { ready: true, playerState: 1 });
  assert.deepEqual(parseYouTubeMessage({ event: "infoDelivery", info: { muted: false } }), { ready: true, muted: false }, "an already-parsed object");
});

test("parseYouTubeMessage: anything else is null, odd field types are ignored", () => {
  const { parseYouTubeMessage } = require("../src/lib/youtube.ts");
  for (const data of [
    "hello", "", "{", "1", "null", '"onReady"', "[]", "[1,2]",
    '{"event":"apiInfoDelivery","info":{"namespaces":["captions"]}}',
    '{"event":"alreadyInitialized"}',
    '{"event":"command","func":"unMute","args":[]}',
    '{"info":{"muted":true}}',
    '{"event":7}',
    null, undefined, 42, true, [], { type: "webpackOk" },
  ]) assert.equal(parseYouTubeMessage(data), null, JSON.stringify(data));
  assert.deepEqual(parseYouTubeMessage('{"event":"infoDelivery","info":{"muted":"true","playerState":"1"}}'), { ready: true });
  assert.deepEqual(parseYouTubeMessage('{"event":"infoDelivery","info":"muted"}'), { ready: true });
});

/** A fake iframe + window around linkYouTubePlayer: records what we post, lets the "player" answer. */
function fakePlayer({ crossOriginAlready = false } = {}) {
  const { linkYouTubePlayer, YOUTUBE_PLAYER_ORIGIN } = require("../src/lib/youtube.ts");
  const posted = [];
  const contentWindow = {
    postMessage(data, targetOrigin) {
      assert.equal(targetOrigin, YOUTUBE_PLAYER_ORIGIN, "never posts to any other origin");
      posted.push(JSON.parse(data));
    },
  };
  const on = { iframe: {}, win: {} };
  const iframe = {
    contentWindow,
    contentDocument: crossOriginAlready ? null : {}, // {} = the initial about:blank
    addEventListener: (type, fn) => (on.iframe[type] = fn),
    removeEventListener: (type, fn) => on.iframe[type] === fn && delete on.iframe[type],
  };
  const timers = new Map();
  let nextTimer = 1;
  const win = {
    addEventListener: (type, fn) => (on.win[type] = fn),
    removeEventListener: (type, fn) => on.win[type] === fn && delete on.win[type],
    setInterval: (fn) => (timers.set(nextTimer, fn), nextTimer++),
    clearInterval: (id) => timers.delete(id),
  };
  const updates = [];
  const link = linkYouTubePlayer(iframe, (u) => updates.push(u), win);
  return {
    link, posted, updates, timers, on,
    load: () => on.iframe.load?.(),
    tick: () => [...timers.values()].forEach((fn) => fn()),
    say: (data, { origin = YOUTUBE_PLAYER_ORIGIN, source = contentWindow } = {}) => on.win.message?.({ origin, source, data }),
    commands: () => posted.filter((m) => m.event === "command").map((m) => [m.func, ...m.args]),
    knocks: () => posted.filter((m) => m.event === "listening").length,
  };
}

test("linkYouTubePlayer knocks with 'listening' after load until the player answers, then subscribes to refusals", () => {
  const p = fakePlayer();
  assert.equal(p.posted.length, 0, "nothing is posted into the initial about:blank");
  p.load();
  assert.deepEqual(p.posted[0], { event: "listening", id: 1, channel: "widget" });
  p.tick();
  p.tick();
  assert.equal(p.knocks(), 3, "repeats while the player is still starting");
  p.say(MSG.initial);
  assert.equal(p.timers.size, 0, "stops knocking once it answers");
  assert.deepEqual(p.commands(), [["addEventListener", "onAutoplayBlocked"]]);
  for (const m of p.posted) assert.equal(m.channel, "widget");
  p.say(MSG.ready);
  assert.deepEqual(p.updates, [{ ready: true, muted: true, playerState: 3 }, { ready: true }]);

  const q = fakePlayer({ crossOriginAlready: true });
  assert.equal(q.knocks(), 1, "already on YouTube's page: knocks at once");
});

test("linkYouTubePlayer: sound on = unMute + volume 100 + playVideo; mute = mute only", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.setMuted(false);
  assert.deepEqual(p.commands().slice(1), [["unMute"], ["setVolume", 100], ["playVideo"]]);
  p.link.setMuted(true);
  assert.deepEqual(p.commands().slice(4), [["mute"]], "muting never restarts a video the viewer paused");
});

test("linkYouTubePlayer: a choice made before the player answers is sent once it does (latest only)", () => {
  const p = fakePlayer();
  p.load();
  p.link.setMuted(false);
  p.link.setMuted(true);
  p.link.setMuted(false);
  assert.deepEqual(p.commands(), [], "nothing reaches a player that is not listening yet");
  p.say(MSG.ready);
  assert.deepEqual(p.commands(), [["addEventListener", "onAutoplayBlocked"], ["unMute"], ["setVolume", 100], ["playVideo"]]);
});

test("linkYouTubePlayer: setPlaying sends pauseVideo / playVideo and nothing else", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.setPlaying(false);
  p.link.setPlaying(true);
  assert.deepEqual(p.commands().slice(1), [["pauseVideo"], ["playVideo"]]);
  for (const m of p.posted.filter((m) => m.event === "command")) assert.deepEqual(Object.keys(m).sort(), ["args", "channel", "event", "func", "id"]);
  p.link.setPlaying(false);
  p.link.setMuted(true);
  assert.deepEqual(p.commands().slice(-2), [["pauseVideo"], ["mute"]], "muting a paused video keeps it paused");
});

test("linkYouTubePlayer: play / pause before the player answers is queued (latest only), after the sound choice", () => {
  const p = fakePlayer();
  p.load();
  p.link.setPlaying(false);
  p.link.setPlaying(true);
  p.link.setPlaying(false);
  assert.deepEqual(p.commands(), [], "nothing reaches a player that is not listening yet");
  p.say(MSG.ready);
  assert.deepEqual(p.commands(), [["addEventListener", "onAutoplayBlocked"], ["pauseVideo"]]);
  p.say(MSG.paused);
  assert.equal(p.commands().length, 2, "sent once");

  // "Sound on, then Pause": paused with sound.
  const q = fakePlayer();
  q.load();
  q.link.setMuted(false);
  q.link.setPlaying(false);
  q.say(MSG.ready);
  assert.deepEqual(q.commands().slice(1), [["unMute"], ["setVolume", 100], ["playVideo"], ["pauseVideo"]]);

  // "Pause, then Sound on": sound on plays, the earlier pause is dropped.
  const r = fakePlayer();
  r.load();
  r.link.setPlaying(false);
  r.link.setMuted(false);
  r.say(MSG.ready);
  assert.deepEqual(r.commands().slice(1), [["unMute"], ["setVolume", 100], ["playVideo"]]);

  // A reloaded player waits again; disconnect sends nothing more.
  const s = fakePlayer();
  s.load();
  s.say(MSG.ready);
  s.load();
  s.link.setPlaying(false);
  assert.deepEqual(s.commands(), [["addEventListener", "onAutoplayBlocked"]], "waits for the new player");
  s.say(MSG.ready);
  assert.deepEqual(s.commands().slice(-1), [["pauseVideo"]]);
  s.link.disconnect();
  s.say(MSG.ready);
  assert.equal(s.updates.length, 2, "no updates after disconnect");
});

test("linkYouTubePlayer: Play after a paused sound-on video, refused by the browser, falls back to muted playback", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.setMuted(false);
  p.say(MSG.unmuted);
  p.link.setPlaying(false);
  p.link.setPlaying(true);
  p.say(MSG.paused);
  p.say(MSG.blocked);
  assert.deepEqual(p.commands().slice(-4), [["pauseVideo"], ["playVideo"], ["mute"], ["playVideo"]]);
});

test("linkYouTubePlayer: only the nocookie origin AND this iframe's window are heard", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.muted, { origin: "https://evil.example" });
  p.say(MSG.muted, { origin: "https://www.youtube.com" });
  p.say(MSG.muted, { source: {} }); // another frame on the page
  p.say("not json");
  p.say('{"event":"apiInfoDelivery","info":{}}');
  assert.deepEqual(p.updates, []);
  assert.equal(p.timers.size, 1, "still knocking: none of those was our player");
});

test("linkYouTubePlayer: a refused unmute (player says muted:false, paused, onAutoplayBlocked) falls back to muted playback once", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.setMuted(false);
  // What Chromium's player posted when the unmute had no accepted gesture:
  p.say(MSG.unmuted);
  p.say(MSG.paused);
  p.say(MSG.blocked);
  assert.deepEqual(p.commands().slice(-2), [["mute"], ["playVideo"]], "keeps looping, muted");
  assert.ok(p.updates.some((u) => u.autoplayBlocked));
  const sent = p.commands().length;
  p.say(MSG.blocked); // even muted playback blocked (e.g. Low Power Mode): no loop
  assert.equal(p.commands().length, sent);

  // A refusal with no sound request (muted autoplay itself blocked) sends nothing.
  const q = fakePlayer();
  q.load();
  q.say(MSG.initial);
  q.say(MSG.blocked);
  assert.deepEqual(q.commands(), [["addEventListener", "onAutoplayBlocked"]]);
  // Nor after the viewer muted again.
  q.link.setMuted(false);
  q.link.setMuted(true);
  q.say(MSG.blocked);
  assert.deepEqual(q.commands().slice(-1), [["mute"]]);
});

test("linkYouTubePlayer: a reloaded player is knocked again; disconnect stops everything", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.ready);
  p.load(); // the iframe navigated again
  assert.equal(p.timers.size, 1);
  p.link.setMuted(false);
  assert.deepEqual(p.commands(), [["addEventListener", "onAutoplayBlocked"]], "waits for the new player");
  p.say(MSG.ready);
  assert.deepEqual(p.commands().slice(-3), [["unMute"], ["setVolume", 100], ["playVideo"]]);

  const q = fakePlayer();
  q.load();
  q.link.disconnect();
  assert.equal(q.timers.size, 0);
  assert.equal(q.on.win.message, undefined);
  assert.equal(q.on.iframe.load, undefined);
});

const LABELS = {
  soundOn: "Sound on",
  mute: "Mute",
  play: "Play",
  pause: "Pause",
  playingMuted: "Playing muted · loops",
  playingSound: "Playing with sound",
  paused: "Paused",
};

/** renderToString of YouTubeEmbed; `live` renders what the browser shows once
 *  it knows its origin (the server snapshot is always null). */
function renderEmbed(props, { live = false } = {}) {
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const YouTubeEmbed = require("../src/components/youtube-embed.tsx").default;
  const el = React.createElement(YouTubeEmbed, { id: V, title: "Squat", playLabel: "Play Squat", ...props });
  if (!live) return renderToString(el).replace(/&amp;/g, "&");
  const real = React.useSyncExternalStore;
  const hadWindow = "window" in globalThis;
  globalThis.window = { location: { origin: "https://www.trainwithalisan.com" } };
  React.useSyncExternalStore = (_subscribe, getSnapshot) => getSnapshot();
  try {
    return renderToString(el).replace(/&amp;/g, "&");
  } finally {
    React.useSyncExternalStore = real;
    if (!hadWindow) delete globalThis.window;
  }
}

test("YouTubeEmbed on the server: default path unchanged, muted-loop waits for the browser's origin, flush drops the corners", () => {
  const { youtubePlayerUrl, youtubeThumb } = require("../src/lib/youtube.ts");
  const html = (props) => renderEmbed(props);

  // Facade first, in both modes: no YouTube request before the tap.
  for (const mode of ["default", "muted-loop"]) {
    const facade = html({ mode, labels: LABELS });
    assert.doesNotMatch(facade, /<iframe/, mode);
    assert.match(facade, /aria-label="Play Squat"/, mode);
    assert.match(facade, /rounded-xl/, mode);
    assert.doesNotMatch(facade, /Playing muted|>Pause<|>Sound on</, `${mode}: no control row before the player`);
  }
  // Default: exactly today's box, no 200 px floor, no wrapper.
  assert.ok(html({}).startsWith('<div class="relative aspect-video w-full overflow-hidden bg-video-tile rounded-xl"><button'));
  assert.doesNotMatch(html({}), /min-h-\[200px\]/);
  // Muted-loop facade: the same box at least 200 px tall, in a wrapper the row joins later.
  assert.ok(
    html({ mode: "muted-loop", labels: LABELS }).startsWith(
      '<div class="w-full"><div class="relative aspect-video w-full overflow-hidden bg-video-tile min-h-[200px] rounded-xl"><button',
    ),
  );
  // Default + autoplay: today's player, origin-only Referer.
  const player = html({ autoplay: true });
  assert.ok(player.includes(`src="${youtubePlayerUrl(V)}"`));
  assert.match(player, /referrerPolicy="strict-origin-when-cross-origin"/i);
  assert.doesNotMatch(player, /enablejsapi|mute=1|controls=0|Sound on/);
  // Muted-loop + autoplay on the server: the poster (no origin yet, so no
  // iframe and no hydration mismatch); the player comes right after hydration.
  const ssr = html({ autoplay: true, mode: "muted-loop", labels: LABELS });
  assert.doesNotMatch(ssr, /<iframe|<button/);
  assert.ok(ssr.includes(`src="${youtubeThumb(V)}"`));
  assert.match(ssr, /min-h-\[200px\]/);
  assert.doesNotMatch(ssr, /Playing muted|Pause|Sound on/);
  // flush: edge to edge, no rounded corners, in both modes; className is appended.
  assert.doesNotMatch(html({ flush: true }), /rounded-xl/);
  assert.doesNotMatch(html({ flush: true, mode: "muted-loop", autoplay: true }), /rounded-xl/);
  const edge = html({ flush: true, mode: "muted-loop", className: "sm:rounded-xl" });
  assert.match(edge, /class="relative aspect-video w-full overflow-hidden bg-video-tile min-h-\[200px\] sm:rounded-xl"/);
  assert.match(html({ className: "max-w-md" }), /^<div class="relative aspect-video w-full overflow-hidden bg-video-tile rounded-xl max-w-md">/);
});

test("YouTubeEmbed muted-loop in the browser: the iframe alone in the 16:9 box, the control row below it", () => {
  const { youtubeMutedLoopUrl } = require("../src/lib/youtube.ts");
  const html = renderEmbed(
    { mode: "muted-loop", autoplay: true, labels: LABELS, flush: true, className: "sm:rounded-xl", controlsClassName: "px-4 sm:px-0" },
    { live: true },
  );
  const m = /^<div class="w-full"><div class="([^"]*)">(<iframe [^>]*><\/iframe>)<\/div>(<div [\s\S]*)<\/div>$/.exec(html);
  assert.ok(m, `wrapper > [16:9 box > iframe only] + row:\n${html}`);
  const [, box, iframe, row] = m;
  assert.equal(box, "relative aspect-video w-full overflow-hidden bg-video-tile min-h-[200px] sm:rounded-xl");
  assert.ok(iframe.includes(`src="${youtubeMutedLoopUrl(V, "https://www.trainwithalisan.com")}"`));
  assert.match(iframe, /referrerPolicy="strict-origin-when-cross-origin"/i);
  assert.match(iframe, /title="Squat"/);
  // Nothing positioned over (or next to) the live player, anywhere in the markup.
  assert.doesNotMatch(html, /\babsolute\b|\binset-|\bz-\d/);
  // The row: status left, Pause / Play and Sound on / Mute right, wraps on narrow phones.
  assert.match(row, /^<div class="flex flex-wrap items-center justify-between [^"]*px-4 sm:px-0" data-twa-player-controls="true">/);
  assert.match(row, /<p class="[^"]*text-\[13px\][^"]*text-muted-foreground[^"]*">Playing muted · loops<\/p>/);
  const buttons = row.match(/<button[\s\S]*?<\/button>/g);
  assert.equal(buttons.length, 2);
  assert.match(buttons[0], /<\/svg>Pause<\/button>$/, "playing at first: the action is Pause");
  assert.match(buttons[1], /<\/svg>Sound on<\/button>$/, "muted at first: the action is Sound on");
  for (const b of buttons) {
    const classes = /class="([^"]*)"/.exec(b)[1].split(" ");
    for (const cls of ["min-h-11", "rounded-full", "border", "border-border", "text-foreground", "text-sm", "font-bold", "focus-visible:outline-brand"])
      assert.ok(classes.includes(cls), cls);
    assert.doesNotMatch(b, /hover:|text-white|bg-black|aria-label/);
    assert.match(b, /type="button"/);
    assert.match(b, /<svg[^>]*aria-hidden="true"/);
  }
  assert.match(buttons[0], /lucide-pause/);
  assert.match(buttons[1], /lucide-volume-2/);

  // Translated labels go straight through; a forgotten labels prop falls back to English, never empty buttons.
  const tr = renderEmbed(
    { mode: "muted-loop", autoplay: true, labels: { ...LABELS, pause: "Duraklat", soundOn: "Sesi aç", playingMuted: "Sessiz oynuyor · döngüde" } },
    { live: true },
  );
  assert.match(tr, />Sessiz oynuyor · döngüde<\/p>/);
  assert.match(tr, /<\/svg>Duraklat<\/button>/);
  assert.match(tr, /<\/svg>Sesi aç<\/button>/);
  assert.match(tr, /class="relative aspect-video w-full overflow-hidden bg-video-tile min-h-\[200px\] rounded-xl"/, "rounded when not flush");
  const fallback = renderEmbed({ mode: "muted-loop", autoplay: true }, { live: true });
  assert.match(fallback, />Playing muted · loops<\/p>/);
  assert.match(fallback, /<\/svg>Pause<\/button>/);
  assert.match(fallback, /<\/svg>Sound on<\/button>/);
});

test("YouTubeEmbed source: the muted-loop player and its row follow the rules", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "../src/components/youtube-embed.tsx"), "utf8");
  // Every iframe in the file sends the origin only (Error 153 otherwise).
  const iframes = src.match(/<iframe[\s\S]*?\/>/g);
  assert.equal(iframes.length, 2);
  for (const tag of iframes) {
    assert.match(tag, /referrerPolicy="strict-origin-when-cross-origin"/);
    assert.match(tag, /allow=\{PLAYER_ALLOW\}/);
  }
  assert.match(src, /src=\{youtubeMutedLoopUrl\(id, origin\)\}/);
  assert.match(src, /PLAYER_ALLOW =\s*"accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"/);
  assert.match(src, /mutedLoop \? " min-h-\[200px\]" : ""/, "YouTube's 200 px minimum on narrow screens");

  // The live player: the 16:9 box holds the iframe alone, nothing absolutely
  // positioned anywhere in it (YouTube RMF: no overlays on the player).
  const start = src.indexOf("function MutedLoopPlayer(");
  assert.ok(start > 0);
  const player = src.slice(start);
  assert.match(player, /<div className=\{boxClassName\}>\s*<iframe[\s\S]*?\/>\s*<\/div>/);
  assert.doesNotMatch(player, /absolute|inset-|z-\d|hover:|text-white|bg-black/);
  // The row reads every label, and follows the player's state.
  for (const key of ["pause", "play", "soundOn", "mute", "playingMuted", "playingSound", "paused"])
    assert.match(player, new RegExp(`label\\("${key}"\\)`), key);
  assert.match(player, /reduceYouTubeLoop\(s, update\)/);
  assert.match(player, /setPlaying\(next\)/);
  assert.match(player, /setMuted\(next\)/);
  // Pill buttons: 44 px, 1 px token border, token text, visible keyboard focus.
  const rowButton = /const ROW_BUTTON =\s*"([^"]+)"/.exec(src)[1];
  for (const cls of ["min-h-11", "rounded-full", "border", "border-border", "text-foreground", "focus-visible:outline-2", "focus-visible:outline-brand"])
    assert.ok(rowButton.split(" ").includes(cls), cls);
  assert.doesNotMatch(rowButton, /hover:|text-white|bg-black|#[0-9a-f]{3}/i);
  // No YouTube script tag or library: postMessage only.
  assert.doesNotMatch(src, /<script|iframe_api|youtube\.com\/iframe_api/);
});

