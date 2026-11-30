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

test("isYouTubeId and youtubeWatchUrl: the unavailable box links only a valid id", () => {
  const { isYouTubeId, youtubeWatchUrl } = require("../src/lib/youtube.ts");
  assert.equal(isYouTubeId(V), true);
  assert.equal(isYouTubeId("a-b_c1234XY"), true);
  for (const bad of [null, undefined, "", "short", `${V}x`, "videoseries", "live_stream", `https://youtu.be/${V}`, "abc def ghi"])
    assert.equal(isYouTubeId(bad), false, String(bad));
  assert.equal(youtubeWatchUrl(V), `https://www.youtube.com/watch?v=${V}`);
  assert.equal(normalizeYouTubeUrl(`https://youtu.be/${V}`), youtubeWatchUrl(V), "the same page the library stores");
});

test("muted-loop player URL: muted autoplay, inline, YouTube's own controls, loop of the one video and the IFrame API", () => {
  const { youtubeMutedLoopUrl, youtubePlayerUrl, youtubeListThumb } = require("../src/lib/youtube.ts");
  const url = youtubeMutedLoopUrl(V, "https://www.trainwithalisan.com");
  assert.ok(url.startsWith(`${youtubePlayerUrl(V)}&`), "keeps autoplay=1&playsinline=1&rel=0");
  const q = new URL(url).searchParams;
  assert.equal(q.get("autoplay"), "1");
  assert.equal(q.get("playsinline"), "1", "an iPhone plays it in the page");
  assert.equal(q.get("rel"), "0");
  assert.equal(q.get("mute"), "1", "muted autoplay is the one iOS allows without a tap");
  assert.equal(q.get("controls"), "1", "fullscreen, sound and seeking come from YouTube");
  assert.equal(q.get("loop"), "1");
  assert.equal(q.get("playlist"), V, "loop needs the video as its own playlist");
  assert.equal(q.get("enablejsapi"), "1");
  assert.equal(q.get("origin"), "https://www.trainwithalisan.com", "origin only, never a path");
  assert.equal(new URL(url).hostname, "www.youtube-nocookie.com");
  assert.equal(new URL(url).pathname, `/embed/${V}`);
  assert.equal([...q.keys()].length, new Set(q.keys()).size, "no parameter twice");
  assert.equal(
    youtubeMutedLoopUrl(V, "http://localhost:3000"),
    `https://www.youtube-nocookie.com/embed/${V}?autoplay=1&playsinline=1&rel=0&mute=1&controls=1&loop=1&playlist=${V}&enablejsapi=1&origin=http%3A%2F%2Flocalhost%3A3000`,
  );
  assert.equal(youtubeListThumb(V), `https://i.ytimg.com/vi/${V}/mqdefault.jpg`);
});

test("default player URL is unchanged (admin editor, library): no controls parameter, no API, not muted", () => {
  const { youtubePlayerUrl } = require("../src/lib/youtube.ts");
  assert.equal(youtubePlayerUrl(V), `https://www.youtube-nocookie.com/embed/${V}?autoplay=1&playsinline=1&rel=0`);
});

test("isMissingYouTubeThumb: broken (0) or YouTube's 120x90 grey placeholder; real mq / hq thumbnails are wider", () => {
  const { isMissingYouTubeThumb } = require("../src/lib/youtube.ts");
  for (const w of [0, 90, 120]) assert.equal(isMissingYouTubeThumb(w), true, String(w));
  for (const w of [320, 480]) assert.equal(isMissingYouTubeThumb(w), false, String(w));
});

// Real messages the nocookie player posted in the WebKit / Chromium harness.
const MSG = {
  initial: '{"event":"initialDelivery","info":{"muted":true,"volume":100,"playerState":3,"currentTime":0},"channel":"widget","id":1}',
  ready: '{"event":"onReady","info":null,"channel":"widget","id":1}',
  muted: '{"event":"infoDelivery","info":{"muted":true,"volume":100},"channel":"widget","id":1}',
  playing: '{"event":"infoDelivery","info":{"playerState":1,"currentTime":0.4},"channel":"widget","id":1}',
  paused: '{"event":"infoDelivery","info":{"playerState":2,"currentTime":3.566768,"duration":1344},"channel":"widget","id":1}',
  time: '{"event":"infoDelivery","info":{"currentTime":5.11},"channel":"widget","id":1}',
  blocked: '{"event":"onAutoplayBlocked","info":null,"channel":"widget","id":1}',
  error: '{"event":"onError","info":150,"channel":"widget","id":1}',
};

test("parseYouTubeMessage reads the player's readiness, state and errors", () => {
  const { parseYouTubeMessage } = require("../src/lib/youtube.ts");
  assert.deepEqual(parseYouTubeMessage(MSG.initial), { ready: true, playerState: 3 });
  assert.deepEqual(parseYouTubeMessage(MSG.ready), { ready: true });
  assert.deepEqual(parseYouTubeMessage(MSG.playing), { ready: true, playerState: 1 });
  assert.deepEqual(parseYouTubeMessage(MSG.paused), { ready: true, playerState: 2 });
  assert.deepEqual(parseYouTubeMessage(MSG.muted), { ready: true }, "the sound is YouTube's business now");
  assert.deepEqual(parseYouTubeMessage(MSG.time), { ready: true }, "time ticks say nothing");
  assert.deepEqual(parseYouTubeMessage('{"event":"onStateChange","info":1,"channel":"widget","id":1}'), { ready: true, playerState: 1 });
  assert.deepEqual(parseYouTubeMessage({ event: "infoDelivery", info: { playerState: 2 } }), { ready: true, playerState: 2 }, "an already-parsed object");
  // onError, with every documented code; any error counts.
  for (const code of [2, 5, 100, 101, 150, 153])
    assert.deepEqual(parseYouTubeMessage(`{"event":"onError","info":${code},"channel":"widget","id":1}`), { ready: true, error: code }, String(code));
  assert.deepEqual(parseYouTubeMessage(MSG.error), { ready: true, error: 150 });
  assert.deepEqual(parseYouTubeMessage('{"event":"onError","info":"101"}'), { ready: true, error: 101 });
  assert.deepEqual(parseYouTubeMessage('{"event":"onError","info":null}'), { ready: true, error: 0 }, "an error without a code is still an error");
});

test("parseYouTubeMessage: anything else is null, odd field types are ignored", () => {
  const { parseYouTubeMessage } = require("../src/lib/youtube.ts");
  for (const data of [
    "hello", "", "{", "1", "null", '"onReady"', "[]", "[1,2]",
    '{"event":"apiInfoDelivery","info":{"namespaces":["captions"]}}',
    '{"event":"alreadyInitialized"}',
    '{"event":"command","func":"unMute","args":[]}',
    '{"event":"onVolumeChange","info":{"muted":false}}',
    MSG.blocked,
    '{"info":{"playerState":1}}',
    '{"event":7}',
    null, undefined, 42, true, [], { type: "webpackOk" },
  ]) assert.equal(parseYouTubeMessage(data), null, JSON.stringify(data));
  assert.deepEqual(parseYouTubeMessage('{"event":"infoDelivery","info":{"playerState":"1"}}'), { ready: true });
  assert.deepEqual(parseYouTubeMessage('{"event":"infoDelivery","info":"playing"}'), { ready: true });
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

test("linkYouTubePlayer knocks with 'listening' after load until the player answers, then subscribes to errors", () => {
  const p = fakePlayer();
  assert.equal(p.posted.length, 0, "nothing is posted into the initial about:blank");
  p.load();
  assert.deepEqual(p.posted[0], { event: "listening", id: 1, channel: "widget" });
  p.tick();
  p.tick();
  assert.equal(p.knocks(), 3, "repeats while the player is still starting");
  p.say(MSG.initial);
  assert.equal(p.timers.size, 0, "stops knocking once it answers");
  assert.deepEqual(p.commands(), [["addEventListener", "onError"]]);
  for (const m of p.posted) assert.equal(m.channel, "widget");
  p.say(MSG.ready);
  p.say(MSG.error);
  assert.deepEqual(p.updates, [{ ready: true, playerState: 3 }, { ready: true }, { ready: true, error: 150 }]);
  assert.equal(p.commands().length, 1, "subscribed once");

  const q = fakePlayer({ crossOriginAlready: true });
  assert.equal(q.knocks(), 1, "already on YouTube's page: knocks at once");
});

test("linkYouTubePlayer: setPlaying sends pauseVideo / playVideo and nothing else", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.setPlaying(false);
  p.link.setPlaying(true);
  assert.deepEqual(p.commands().slice(1), [["pauseVideo"], ["playVideo"]]);
  for (const m of p.posted.filter((m) => m.event === "command")) assert.deepEqual(Object.keys(m).sort(), ["args", "channel", "event", "func", "id"]);
  assert.equal(typeof p.link.setMuted, "undefined", "no sound control of ours: YouTube's own button");
});

test("linkYouTubePlayer: play / pause before the player answers is queued (latest only)", () => {
  const p = fakePlayer();
  p.load();
  p.link.setPlaying(false);
  p.link.setPlaying(true);
  p.link.setPlaying(false);
  assert.deepEqual(p.commands(), [], "nothing reaches a player that is not listening yet");
  p.say(MSG.ready);
  assert.deepEqual(p.commands(), [["addEventListener", "onError"], ["pauseVideo"]]);
  p.say(MSG.paused);
  assert.equal(p.commands().length, 2, "sent once");

  // Nothing asked before the answer: nothing sent but the subscription.
  const q = fakePlayer();
  q.load();
  q.say(MSG.ready);
  assert.deepEqual(q.commands(), [["addEventListener", "onError"]]);
});

test("linkYouTubePlayer: only the nocookie origin AND this iframe's window are heard", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.paused, { origin: "https://evil.example" });
  p.say(MSG.paused, { origin: "https://www.youtube.com" });
  p.say(MSG.error, { source: {} }); // another frame on the page
  p.say("not json");
  p.say('{"event":"apiInfoDelivery","info":{}}');
  assert.deepEqual(p.updates, []);
  assert.equal(p.timers.size, 1, "still knocking: none of those was our player");
});

test("linkYouTubePlayer: a reloaded player is knocked again; disconnect stops everything", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.ready);
  p.load(); // the iframe navigated again
  assert.equal(p.timers.size, 1);
  p.link.setPlaying(false);
  assert.deepEqual(p.commands(), [["addEventListener", "onError"]], "waits for the new player");
  p.say(MSG.ready);
  assert.deepEqual(p.commands().slice(-2), [["addEventListener", "onError"], ["pauseVideo"]], "the new player subscribes again");
  p.link.disconnect();
  p.say(MSG.playing);
  assert.equal(p.updates.length, 2, "no updates after disconnect");

  const q = fakePlayer();
  q.load();
  q.link.disconnect();
  assert.equal(q.timers.size, 0);
  assert.equal(q.on.win.message, undefined);
  assert.equal(q.on.iframe.load, undefined);
});

// ---------------------------------------------------------------------------
// One video at a time: createYouTubeLoopCoordinator

/** A coordinator on a fake clock; every command lands in `log` as "A:play" / "A:pause". */
function loops() {
  const { createYouTubeLoopCoordinator } = require("../src/lib/youtube.ts");
  let clock = 1000;
  const c = createYouTubeLoopCoordinator(() => clock);
  const log = [];
  const open = (name) => c.register((play) => log.push(`${name}:${play ? "play" : "pause"}`));
  return { c, open, wait: (ms) => (clock += ms), take: () => log.splice(0) };
}
const state = (playerState) => ({ ready: true, playerState });
const PLAYING = state(1);
const PAUSED = state(2);

test("one player: plays (its URL autoplays) while at least half is on screen and the page is visible", () => {
  const { YOUTUBE_LOOP_GRACE_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  const a = L.open("A");
  assert.deepEqual(L.take(), [], "a new player already plays from its URL: nothing to send");
  a.setVisibility(1);
  a.setVisibility(0.7);
  a.setVisibility(0.5);
  assert.deepEqual(L.take(), [], "half counts as on screen; no repeats");
  a.report(state(3));
  a.report(PLAYING);
  assert.deepEqual(L.take(), []);
  a.setVisibility(0.49);
  assert.deepEqual(L.take(), ["A:pause"], "under half: pause");
  a.setVisibility(0);
  assert.deepEqual(L.take(), [], "already paused");
  L.wait(YOUTUBE_LOOP_GRACE_MS);
  a.report(PAUSED);
  a.setVisibility(0.8);
  assert.deepEqual(L.take(), ["A:play"], "back on screen: plays again");
  L.c.setPageVisible(false);
  assert.deepEqual(L.take(), ["A:pause"], "page hidden: pause");
  L.c.setPageVisible(false);
  assert.deepEqual(L.take(), []);
  L.c.setPageVisible(true);
  assert.deepEqual(L.take(), ["A:play"], "page visible again: plays");
  a.unregister();
  a.setVisibility(0);
  a.report(PAUSED);
  assert.deepEqual(L.take(), [], "nothing after unregister");
});

test("several players: the most recently opened one on screen plays, every other pauses (pauses first)", () => {
  const L = loops();
  const a = L.open("A");
  const b = L.open("B");
  assert.deepEqual(L.take(), ["A:pause"], "B opened last: A pauses, B autoplays");
  const c = L.open("C");
  assert.deepEqual(L.take(), ["B:pause"]);
  c.setVisibility(0.3);
  assert.deepEqual(L.take(), ["C:pause", "B:play"], "C under half: the newest one on screen (B) plays");
  b.setVisibility(0);
  assert.deepEqual(L.take(), ["B:pause", "A:play"]);
  c.setVisibility(0.9);
  assert.deepEqual(L.take(), ["A:pause", "C:play"], "the pause goes out before the play");
  c.unregister();
  assert.deepEqual(L.take(), ["A:play"], "C closed: A is the newest one on screen");
  a.unregister();
  b.unregister();
  assert.deepEqual(L.take(), []);
  const d = L.open("D");
  d.setVisibility(0.6);
  assert.deepEqual(L.take(), [], "a lone new player just plays");
});

test("a player opened while the page is hidden, or that turns out off screen, is told to pause; the URL's late autoplay is paused too", () => {
  const { YOUTUBE_LOOP_GRACE_MS, YOUTUBE_LOOP_AUTOPLAY_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  L.c.setPageVisible(false);
  const a = L.open("A");
  assert.deepEqual(L.take(), ["A:pause"]);
  L.wait(4000); // a slow player: ready long after the command
  a.report(state(-1));
  L.wait(YOUTUBE_LOOP_GRACE_MS + 500);
  a.report(PLAYING); // its autoplay=1 started after our pause landed
  assert.deepEqual(L.take(), ["A:pause"], "the first play within the autoplay window is the URL, not the viewer");
  a.report(PAUSED);
  assert.deepEqual(L.take(), []);
  L.c.setPageVisible(true);
  assert.deepEqual(L.take(), ["A:play"]);

  // After the window, a first play while we want a pause is the viewer's own tap.
  const M = loops();
  M.open("X");
  const b = M.open("B");
  b.setVisibility(0.2);
  assert.deepEqual(M.take(), ["X:pause", "B:pause", "X:play"]);
  b.report(state(5));
  M.wait(YOUTUBE_LOOP_AUTOPLAY_MS + 1);
  b.report(PLAYING);
  assert.deepEqual(M.take(), ["X:pause"], "the viewer played B: B plays (under half), X pauses");
});

test("a report from before our command landed is answered by asking again, once", () => {
  const { YOUTUBE_LOOP_GRACE_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  const a = L.open("A");
  a.report(PLAYING);
  L.wait(10_000);
  L.open("B");
  assert.deepEqual(L.take(), ["A:pause"]);
  L.wait(50);
  a.report(PLAYING); // posted before the pause landed (e.g. the loop restarting)
  assert.deepEqual(L.take(), ["A:pause"], "asked again");
  a.report(PAUSED);
  assert.deepEqual(L.take(), []);

  // A second contradiction inside the grace window is believed: the viewer's tap.
  const M = loops();
  const x = M.open("X");
  x.report(PLAYING);
  M.wait(10_000);
  const y = M.open("Y");
  assert.deepEqual(M.take(), ["X:pause"]);
  x.report(PLAYING);
  assert.deepEqual(M.take(), ["X:pause"]);
  M.wait(YOUTUBE_LOOP_GRACE_MS - 100);
  x.report(PLAYING);
  assert.deepEqual(M.take(), ["Y:pause"], "X plays by the viewer's choice, Y pauses");
  y.report(PAUSED);
  assert.deepEqual(M.take(), []);
});

test("the viewer's pause on YouTube's controls holds until the player crosses a visibility line", () => {
  const { YOUTUBE_LOOP_GRACE_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  const a = L.open("A");
  a.report(PLAYING);
  L.wait(YOUTUBE_LOOP_GRACE_MS + 1);
  a.report(PAUSED); // the viewer tapped pause
  assert.deepEqual(L.take(), [], "not fought");
  a.setVisibility(0.9);
  assert.deepEqual(L.take(), [], "still on screen: stays paused");
  L.c.setPageVisible(false);
  L.c.setPageVisible(true);
  assert.deepEqual(L.take(), [], "a hidden page does not undo it");
  // An older player on screen does not take over while the newest is paused by the viewer.
  const M = loops();
  const x = M.open("X");
  const y = M.open("Y");
  assert.deepEqual(M.take(), ["X:pause"]);
  y.report(PLAYING);
  M.wait(YOUTUBE_LOOP_GRACE_MS + 1);
  y.report(PAUSED);
  assert.deepEqual(M.take(), [], "X stays paused too");
  // Scrolled under half and back: the rule again, it resumes.
  a.setVisibility(0.3);
  assert.deepEqual(L.take(), []);
  a.setVisibility(0.8);
  assert.deepEqual(L.take(), ["A:play"]);
  x.unregister();
});

test("the viewer's play on YouTube's controls makes that player the one; a newly opened row wins again", () => {
  const { YOUTUBE_LOOP_GRACE_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  const a = L.open("A");
  a.report(PLAYING);
  const b = L.open("B");
  assert.deepEqual(L.take(), ["A:pause"]);
  a.setVisibility(0.3);
  assert.deepEqual(L.take(), [], "A under half, B plays");
  L.wait(YOUTUBE_LOOP_GRACE_MS + 1);
  a.report(PAUSED);
  L.wait(5000);
  a.report(PLAYING); // the viewer played the older one, although it is under half on screen
  assert.deepEqual(L.take(), ["B:pause"], "B pauses: one at a time");
  b.setVisibility(0.3);
  b.setVisibility(0.9);
  assert.deepEqual(L.take(), [], "B's visibility does not undo the viewer's pick");
  a.setVisibility(0.9);
  assert.deepEqual(L.take(), [], "A on screen and now the most recent: keeps playing");
  a.setVisibility(0.2);
  assert.deepEqual(L.take(), ["A:pause", "B:play"], "A under half: the rule again");
  a.setVisibility(1);
  assert.deepEqual(L.take(), ["B:pause", "A:play"], "A was played last, so it is the most recent");

  // A play on a player under half holds until it crosses a line; opening a row wins over it.
  const M = loops();
  const x = M.open("X");
  const y = M.open("Y");
  x.setVisibility(0.3);
  x.report(PAUSED);
  M.take();
  M.wait(6000);
  x.report(PLAYING);
  assert.deepEqual(M.take(), ["Y:pause"], "X plays although under half: the viewer asked");
  M.open("Z");
  assert.deepEqual(M.take(), ["X:pause"], "a newly opened row is the most recent choice");
  y.unregister();
});

test("a blocked autoplay (e.g. Low Power Mode) is never fought: the viewer's tap on YouTube's play button plays", () => {
  const { YOUTUBE_LOOP_GRACE_MS } = require("../src/lib/youtube.ts");
  const L = loops();
  const a = L.open("A");
  a.report(state(-1));
  L.wait(YOUTUBE_LOOP_GRACE_MS + 1);
  a.report(PAUSED); // the browser refused the muted autoplay
  assert.deepEqual(L.take(), [], "no retry loop");
  L.wait(3000);
  a.report(PLAYING); // the viewer's first tap
  a.report(state(3));
  a.report(PLAYING);
  assert.deepEqual(L.take(), [], "not paused again");

  // Or the player just stays unstarted: the viewer's tap is what we wanted anyway.
  const M = loops();
  const b = M.open("B");
  b.report(state(-1));
  M.wait(8000);
  b.report(PLAYING);
  assert.deepEqual(M.take(), []);
});

test("reports that say nothing about play / pause change nothing", () => {
  const L = loops();
  const a = L.open("A");
  L.open("B");
  L.take();
  for (const s of [-1, 0, 3, 5, undefined]) a.report(state(s));
  a.report({ ready: true, error: 150 });
  a.report({ ready: true });
  assert.deepEqual(L.take(), []);
});

// ---------------------------------------------------------------------------
// The embed

const LABELS = { unavailable: "Video unavailable", watchOnYouTube: "Watch on YouTube" };

/** renderToString of YouTubeEmbed; `live` renders what the browser shows once
 *  it knows its origin (the server snapshot is always null); `failed` renders
 *  the state after the player reported an error. */
function renderEmbed(props, { live = false, failed = false } = {}) {
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const YouTubeEmbed = require("../src/components/youtube-embed.tsx").default;
  const el = React.createElement(YouTubeEmbed, { id: V, title: "Squat", ...props });
  const realStore = React.useSyncExternalStore;
  const realState = React.useState;
  const hadWindow = "window" in globalThis;
  if (live) {
    globalThis.window = { location: { origin: "https://www.trainwithalisan.com" } };
    React.useSyncExternalStore = (_subscribe, getSnapshot) => getSnapshot();
  }
  // The muted-loop player's only useState is the failed video id (null at first).
  if (failed) React.useState = (init) => (init === null ? [props.id ?? V, () => {}] : realState(init));
  try {
    const html = renderToString(el).replace(/&amp;/g, "&");
    // React hoists a preload of an eager image into <head>: no Referer on it either.
    const preload = /^<link rel="preload" as="image" [^>]*\/>/.exec(html)?.[0] ?? "";
    if (preload) assert.match(preload, /referrerPolicy="no-referrer"/);
    return html.slice(preload.length);
  } finally {
    React.useSyncExternalStore = realStore;
    React.useState = realState;
    if (live && !hadWindow) delete globalThis.window;
  }
}

test("YouTubeEmbed on the server: default facade unchanged, muted-loop shows its poster until the browser's origin is known", () => {
  const { youtubePlayerUrl, youtubeThumb } = require("../src/lib/youtube.ts");
  const html = (props) => renderEmbed(props);

  // Default: today's facade, exactly today's box, no 200 px floor.
  const facade = html({ playLabel: "Play Squat" });
  assert.doesNotMatch(facade, /<iframe/);
  assert.match(facade, /aria-label="Play Squat"/);
  assert.ok(facade.startsWith('<div class="relative aspect-video w-full overflow-hidden bg-video-tile rounded-xl"><button'));
  assert.doesNotMatch(facade, /min-h-\[200px\]/);
  // Default + autoplay: today's player, origin-only Referer.
  const player = html({ playLabel: "Play Squat", autoplay: true });
  assert.ok(player.includes(`src="${youtubePlayerUrl(V)}"`));
  assert.match(player, /referrerPolicy="strict-origin-when-cross-origin"/i);
  assert.doesNotMatch(player, /enablejsapi|mute=1|controls=/);

  // Muted-loop on the server: no facade button, no iframe yet (no origin, so
  // no hydration mismatch): the poster in the 16:9 box, at least 200 px tall.
  const ssr = html({ mode: "muted-loop", labels: LABELS });
  assert.equal(
    ssr,
    `<div class="relative aspect-video w-full overflow-hidden bg-video-tile min-h-[200px] rounded-xl"><img src="${youtubeThumb(V)}" alt="" referrerPolicy="no-referrer" class="h-full w-full object-cover"/></div>`,
  );
  // flush: edge to edge, no rounded corners, in both modes; className is appended.
  assert.doesNotMatch(html({ playLabel: "x", flush: true }), /rounded-xl/);
  assert.doesNotMatch(html({ mode: "muted-loop", flush: true }), /rounded-xl/);
  assert.match(
    html({ flush: true, mode: "muted-loop", className: "sm:rounded-xl" }),
    /^<div class="relative aspect-video w-full overflow-hidden bg-video-tile min-h-\[200px\] sm:rounded-xl">/,
  );
  assert.match(html({ playLabel: "x", className: "max-w-md" }), /^<div class="relative aspect-video w-full overflow-hidden bg-video-tile rounded-xl max-w-md">/);
});

test("YouTubeEmbed muted-loop in the browser: the iframe alone in the 16:9 box, nothing under or over it", () => {
  const { youtubeMutedLoopUrl } = require("../src/lib/youtube.ts");
  const html = renderEmbed({ mode: "muted-loop", labels: LABELS, flush: true, className: "sm:rounded-xl" }, { live: true });
  const m = /^<div class="([^"]*)">(<iframe [^>]*><\/iframe>)<\/div>$/.exec(html);
  assert.ok(m, `[16:9 box > iframe only]:\n${html}`);
  const [, box, iframe] = m;
  assert.equal(box, "relative aspect-video w-full overflow-hidden bg-video-tile min-h-[200px] sm:rounded-xl");
  assert.ok(iframe.includes(`src="${youtubeMutedLoopUrl(V, "https://www.trainwithalisan.com")}"`));
  assert.match(iframe, /referrerPolicy="strict-origin-when-cross-origin"/i);
  assert.match(iframe, /title="Squat"/);
  assert.match(iframe, /allowFullScreen=""/i);
  const allow = /allow="([^"]*)"/.exec(iframe)[1].split("; ");
  for (const feature of ["autoplay", "fullscreen", "picture-in-picture", "encrypted-media"]) assert.ok(allow.includes(feature), feature);
  // Nothing positioned over the live player, and no control row of ours.
  assert.doesNotMatch(html, /\babsolute\b|\binset-|\bz-\d|<button|data-twa-player-controls/);
  assert.match(renderEmbed({ mode: "muted-loop" }, { live: true }), /min-h-\[200px\] rounded-xl"/, "rounded when not flush");
});

test("YouTubeEmbed muted-loop, video unavailable: a calm 16:9 box, 'Watch on YouTube' for a valid id only", () => {
  const { youtubeWatchUrl } = require("../src/lib/youtube.ts");
  // The player reported an error (onError): the box replaces the iframe.
  const failed = renderEmbed({ mode: "muted-loop", labels: LABELS, flush: true, className: "sm:rounded-xl" }, { live: true, failed: true });
  assert.doesNotMatch(failed, /<iframe|<img/);
  assert.match(
    failed,
    /^<div class="relative aspect-video w-full overflow-hidden bg-pill min-h-\[200px\] sm:rounded-xl" role="group" aria-label="Squat" data-twa-video-unavailable="true">/,
  );
  assert.match(failed, /<p class="[^"]*text-muted-foreground[^"]*">Video unavailable<\/p>/);
  const link = /<a [^>]*>[\s\S]*?<\/a>/.exec(failed)[0];
  assert.match(link, new RegExp(`href="${youtubeWatchUrl(V).replace(/[?.]/g, "\\$&")}"`));
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/, "a new tab, and no Referer (the private link's token never leaves)");
  assert.match(link, /min-h-11/, "44 px touch target");
  assert.match(link, /text-brand/);
  assert.match(link, />Watch on YouTube(<!-- -->)? <span aria-hidden="true">↗<\/span><\/a>$/);
  assert.match(failed, /lucide-video-off/);
  assert.doesNotMatch(failed, /text-white|bg-black|hover:|\babsolute\b/);
  // Already on the server.
  assert.match(renderEmbed({ mode: "muted-loop", labels: LABELS }, { failed: true }), /Video unavailable/);

  // An id that is not a video id: the box at once (server and browser), and no link.
  for (const live of [false, true]) {
    const bad = renderEmbed({ id: "not-an-id", mode: "muted-loop", labels: LABELS }, { live });
    assert.match(bad, /data-twa-video-unavailable/);
    assert.match(bad, />Video unavailable</);
    assert.doesNotMatch(bad, /<a |<iframe|<img|youtube\.com/);
  }

  // Translated labels go straight through; a forgotten labels prop falls back to English.
  const tr = renderEmbed({ mode: "muted-loop", labels: { unavailable: "Video kullanılamıyor", watchOnYouTube: "YouTube'da izle" } }, { failed: true });
  assert.match(tr, />Video kullanılamıyor<\/p>/);
  assert.match(tr, />YouTube(&#x27;|')da izle(<!-- -->)? <span/);
  const fallback = renderEmbed({ mode: "muted-loop" }, { failed: true });
  assert.match(fallback, />Video unavailable<\/p>/);
  assert.match(fallback, />Watch on YouTube(<!-- -->)? <span/);
});

test("YouTubeEmbed source: the muted-loop player follows the rules", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "../src/components/youtube-embed.tsx"), "utf8");
  // Every iframe in the file sends the origin only (Error 153 otherwise).
  const iframes = src.match(/<iframe[\s\S]*?\/>/g);
  assert.equal(iframes.length, 2);
  for (const tag of iframes) {
    assert.match(tag, /referrerPolicy="strict-origin-when-cross-origin"/);
    assert.match(tag, /allow=\{PLAYER_ALLOW\}/);
    assert.match(tag, /allowFullScreen/);
  }
  // Every image (facade, poster) sends no Referer at all.
  const imgs = src.match(/<img[\s\S]*?\/>/g);
  assert.equal(imgs.length, 2);
  for (const tag of imgs) assert.match(tag, /referrerPolicy="no-referrer"/);
  assert.match(src, /src=\{youtubeMutedLoopUrl\(id, origin\)\}/);
  assert.match(src, /PLAYER_ALLOW =\s*"accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"/);
  assert.match(src, /mutedLoop \? " min-h-\[200px\]" : ""/, "YouTube's 200 px minimum on narrow screens");
  // The default player keeps its facade until the tap (admin editor, library).
  assert.match(src, /const \[play, setPlay\] = useState\(autoplay\)/);

  const start = src.indexOf("function MutedLoopPlayer(");
  assert.ok(start > 0);
  const player = src.slice(start);
  // The live player: the 16:9 box holds the iframe alone, nothing absolutely
  // positioned anywhere in it (YouTube RMF: no overlays on the player).
  assert.match(player, /<div ref=\{boxRef\} className=\{box\("bg-video-tile"\)\}>\s*\{live \? \(\s*<iframe/);
  assert.doesNotMatch(player, /absolute|inset-|z-\d|hover:|text-white|bg-black|<button/);
  // One at a time: registered for as long as the box is mounted, fed by
  // IntersectionObserver (0 and 0.5) and the page's visibility, commands over the link.
  assert.match(player, /loops\.register\(/);
  assert.match(player, /handle\.unregister\(\)/);
  assert.match(player, /addEventListener\("visibilitychange", onPage\)/);
  assert.match(player, /removeEventListener\("visibilitychange", onPage\)/);
  assert.match(player, /linkRef\.current\?\.setPlaying\(play\)/);
  assert.match(player, /handleRef\.current\?\.report\(update\)/);
  assert.match(player, /if \(update\.error !== undefined\) setFailedId\(id\)/, "onError turns the box into 'Video unavailable'");
  assert.match(player, /const valid = isYouTubeId\(id\)/);
  assert.match(src, /threshold: \[0, 0\.5\]/);
  assert.match(src, /observer\.disconnect\(\)/);
  assert.match(src, /const loops = createYouTubeLoopCoordinator\(\)/, "one coordinator for the page");
  // Our control row is gone: no Pause / Sound buttons, no muting of our own.
  assert.doesNotMatch(src, /data-twa-player-controls|setMuted|Volume2|VolumeX|\bPause\b/);
  // No YouTube script tag or library: postMessage only.
  assert.doesNotMatch(src, /<script|iframe_api|youtube\.com\/iframe_api/);
});

// ---------------------------------------------------------------------------
// The list thumbnail

test("ExerciseThumb: the real thumbnail without a Referer; a missing one falls back to the no-video tile", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const ExerciseThumb = require("../src/components/workout/thumb.tsx").default;
  const { youtubeListThumb } = require("../src/lib/youtube.ts");
  const render = (props) => renderToString(React.createElement(ExerciseThumb, props));

  const button = render({ videoId: V, onPlay: () => {}, playLabel: "Play Squat video" });
  assert.match(button, /^<button type="button" aria-label="Play Squat video"/);
  const img = /<img [^>]*>/.exec(button)[0];
  assert.ok(img.includes(`src="${youtubeListThumb(V)}"`));
  assert.match(img, /referrerPolicy="no-referrer"/);
  assert.match(img, /loading="lazy"/);
  assert.match(render({ videoId: V, size: "card" }), /^<span aria-hidden="true" class="relative h-\[45px\] w-20[^"]*bg-video-tile"><img /);
  const none = render({ videoId: null, onPlay: () => {} });
  assert.match(none, /^<span aria-hidden="true" class="[^"]*bg-pill" data-twa-no-video="true">/);
  assert.doesNotMatch(none, /<button|<img/);

  // The fallback: onError, the 120x90 placeholder on load, and an image that
  // already finished before hydration (checked once mounted).
  const src = fs.readFileSync(path.join(__dirname, "../src/components/workout/thumb.tsx"), "utf8");
  assert.match(src, /^"use client";/);
  assert.match(src, /onError=\{\(\) => markMissing\(videoId\)\}/);
  assert.match(src, /onLoad=\{\(e\) => \{\s*if \(isMissingYouTubeThumb\(e\.currentTarget\.naturalWidth\)\) markMissing\(videoId\);/);
  assert.match(src, /img\?\.complete && isMissingYouTubeThumb\(img\.naturalWidth\)/);
  assert.match(src, /if \(!videoId \|\| missing\) \{/, "a missing thumbnail renders the no-video tile");
  assert.match(src, /useSyncExternalStore\(\s*subscribe,[\s\S]*?\(\) => false,\s*\)/, "the server and hydration always render the picture");
});
