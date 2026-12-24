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

test("a video's shape: only a Shorts link says it is vertical, and storing it keeps that", () => {
  const { effectiveVideo } = require("../src/lib/youtube.ts");
  assert.deepEqual(effectiveVideo(`https://www.youtube.com/shorts/${V}?si=x`, null), { id: V, vertical: true });
  assert.deepEqual(effectiveVideo(`https://youtube.com/shorts/${V}`, null), { id: V, vertical: true });
  assert.deepEqual(effectiveVideo(`https://youtu.be/${V}`, null), { id: V, vertical: false });
  // The row's own video wins over the library's, with its own shape.
  assert.deepEqual(effectiveVideo(`https://youtu.be/${V}`, "https://www.youtube.com/shorts/AAAAAAAAAAA"), { id: V, vertical: false });
  assert.deepEqual(effectiveVideo("see notes", `https://www.youtube.com/shorts/${V}`), { id: V, vertical: true });
  assert.equal(effectiveVideo(null, "https://vimeo.com/1"), null);
  assert.equal(normalizeYouTubeUrl(`https://youtube.com/shorts/${V}?si=abc`), `https://www.youtube.com/shorts/${V}`);
  assert.equal(normalizeYouTubeUrl(`https://youtu.be/${V}?si=abc`), `https://www.youtube.com/watch?v=${V}`);
});

test("the deck's player URL: muted, inline, the IFrame API, the page's origin only; YouTube's own controls stay", () => {
  const { youtubeDeckUrl } = require("../src/lib/youtube.ts");
  const u = new URL(youtubeDeckUrl(V, "https://www.trainwithalisan.com"));
  assert.equal(u.hostname, "www.youtube-nocookie.com");
  assert.equal(u.pathname, `/embed/${V}`);
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    autoplay: "0", mute: "1", playsinline: "1", rel: "0", enablejsapi: "1", origin: "https://www.trainwithalisan.com",
  }, "prepared, never started by its address");
});

test("default player URL is unchanged (admin editor, library): no controls=0, no API, not muted", () => {
  const { youtubePlayerUrl } = require("../src/lib/youtube.ts");
  assert.equal(youtubePlayerUrl(V), `https://www.youtube-nocookie.com/embed/${V}?autoplay=1&playsinline=1&rel=0`);
});

// Real messages the nocookie player posted in the WebKit / Chromium harness.
const MSG = {
  initial: `{"event":"initialDelivery","info":{"muted":true,"volume":100,"playerState":3,"currentTime":0,"videoData":{"video_id":"${V}"}},"channel":"widget","id":1}`,
  ready: '{"event":"onReady","info":null,"channel":"widget","id":1}',
  muted: '{"event":"infoDelivery","info":{"muted":true,"volume":100},"channel":"widget","id":1}',
  unmuted: '{"event":"infoDelivery","info":{"muted":false,"volume":100},"channel":"widget","id":1}',
  playing: '{"event":"infoDelivery","info":{"playerState":1,"currentTime":0.2,"duration":15},"channel":"widget","id":1}',
  ended: '{"event":"infoDelivery","info":{"playerState":0,"currentTime":15},"channel":"widget","id":1}',
  blocked: '{"event":"onAutoplayBlocked","info":null,"channel":"widget","id":1}',
  refusedVideo: '{"event":"onError","info":150,"channel":"widget","id":1}',
};
const at = (currentTime) => JSON.stringify({ event: "infoDelivery", info: { currentTime } });

test("parseYouTubeMessage reads the state, the video, the time, the sound, refusals and errors", () => {
  const { parseYouTubeMessage } = require("../src/lib/youtube.ts");
  assert.deepEqual(parseYouTubeMessage(MSG.initial), { ready: true, muted: true, playerState: 3, currentTime: 0, videoId: V });
  assert.deepEqual(parseYouTubeMessage(MSG.ready), { ready: true });
  assert.deepEqual(parseYouTubeMessage(MSG.muted), { ready: true, muted: true });
  assert.deepEqual(parseYouTubeMessage(MSG.playing), { ready: true, playerState: 1, currentTime: 0.2, duration: 15 });
  assert.deepEqual(parseYouTubeMessage(MSG.blocked), { ready: true, autoplayBlocked: true });
  assert.deepEqual(parseYouTubeMessage(MSG.refusedVideo), { ready: true, error: 150 });
  assert.deepEqual(parseYouTubeMessage('{"event":"onError"}'), { ready: true, error: 5 }, "an error without a number is still one");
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

const SUBSCRIBE = [["addEventListener", "onAutoplayBlocked"], ["addEventListener", "onError"]];
const W = "WWWWWWWWWWW";

test("linkYouTubePlayer knocks with 'listening' after load until the player answers, then subscribes", () => {
  const p = fakePlayer();
  assert.equal(p.posted.length, 0, "nothing is posted into the initial about:blank");
  p.load();
  assert.deepEqual(p.posted[0], { event: "listening", id: 1, channel: "widget" });
  p.tick();
  p.tick();
  assert.equal(p.knocks(), 3, "repeats while the player is still starting");
  p.say(MSG.initial);
  assert.equal(p.timers.size, 0, "stops knocking once it answers");
  assert.deepEqual(p.commands(), SUBSCRIBE);
  for (const m of p.posted) assert.equal(m.channel, "widget");
  p.say(MSG.ready);
  assert.equal(p.updates.length, 2);
  assert.equal(p.updates[0].videoId, V);

  const q = fakePlayer({ crossOriginAlready: true });
  assert.equal(q.knocks(), 1, "already on YouTube's page: knocks at once");
});

test("linkYouTubePlayer: nothing plays before a start; the prepared video plays, another one is loaded into the same player", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial); // prepared with V
  assert.deepEqual(p.commands(), SUBSCRIBE, "prepared only");
  p.link.start(V);
  p.link.stop();
  p.link.start(W);
  p.link.stop();
  p.link.start(W);
  assert.deepEqual(p.commands().slice(2), [
    ["mute"], ["playVideo"], ["pauseVideo"], ["mute"],
    ["mute"], ["loadVideoById", W], ["pauseVideo"], ["mute"],
    ["mute"], ["playVideo"],
  ]);
});

test("linkYouTubePlayer: a stopped video stays stopped: one that was still loading, or that a headset starts, is paused at once", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.start(W);
  p.link.stop();
  const sent = p.commands().length;
  p.say(MSG.playing); // the load was on its way
  assert.deepEqual(p.commands().slice(sent), [["pauseVideo"], ["mute"]]);
  p.say(MSG.ended);
  p.say(at(14.9));
  assert.equal(p.commands().length, sent + 2, "and it does not loop");
  p.link.start(W);
  p.say(MSG.playing);
  assert.deepEqual(p.commands().slice(-2), [["mute"], ["playVideo"]], "the next tap plays");
});

test("linkYouTubePlayer: what is asked before the player answers is sent once it does (the latest only)", () => {
  const p = fakePlayer();
  p.load();
  p.link.start("AAAAAAAAAAA");
  p.link.start(W);
  assert.deepEqual(p.commands(), [], "nothing reaches a player that is not listening yet");
  p.say(MSG.ready);
  assert.deepEqual(p.commands(), [...SUBSCRIBE, ["mute"], ["loadVideoById", W]], "loading starts it: no extra play");
  p.say(MSG.playing);
  assert.equal(p.commands().length, 4, "sent once");

  const q = fakePlayer();
  q.load();
  q.link.start(W);
  q.link.stop();
  q.say(MSG.ready);
  assert.deepEqual(q.commands(), SUBSCRIBE, "swiped away before the player was there: it never starts");
});

test("linkYouTubePlayer: the video loops by going back just before its end, once per round; the end itself also restarts it", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.start(V);
  p.say(MSG.playing); // 15 s long
  p.say(at(14.5));
  assert.equal(p.commands().length, 4, "not yet");
  p.say(at(14.7));
  p.say(at(14.9));
  assert.deepEqual(p.commands().slice(4), [["seekTo", 0, true]], "once, while the player still reports the old time");
  p.say(at(0.1));
  p.say(at(14.8));
  assert.equal(p.commands().length, 6, "and again in the next round");
  p.say(MSG.ended);
  assert.deepEqual(p.commands().slice(-2), [["seekTo", 0, true], ["playVideo"]]);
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

test("linkYouTubePlayer: every start is without sound, also when the viewer had turned it on; a refusal is told", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.link.start(V);
  p.say(MSG.playing);
  p.say(MSG.unmuted); // the viewer turned the sound on
  p.link.start(W); // straight on to another one, without a stop in between
  assert.deepEqual(p.commands().slice(-2), [["mute"], ["loadVideoById", W]], "silent before it loads");
  const sent = p.commands().length;
  p.say(MSG.blocked); // Low Power Mode
  assert.equal(p.commands().length, sent, "no second try");
  assert.equal(p.updates.at(-1).autoplayBlocked, true, "the page is told");
});

test("linkYouTubePlayer: a video that can't play here is told, and the player takes the next one", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.initial);
  p.say(MSG.refusedVideo);
  assert.equal(p.updates.at(-1).error, 150);
  p.link.start(W);
  assert.deepEqual(p.commands().slice(-1), [["loadVideoById", W]]);
});

test("linkYouTubePlayer: a reloaded player is knocked again; disconnect stops everything", () => {
  const p = fakePlayer();
  p.load();
  p.say(MSG.ready);
  p.load(); // the iframe navigated again
  assert.equal(p.timers.size, 1);
  p.link.start(W);
  assert.deepEqual(p.commands(), SUBSCRIBE, "waits for the new player");
  p.say(MSG.ready);
  assert.deepEqual(p.commands().slice(-1), [["loadVideoById", W]]);

  const q = fakePlayer();
  q.load();
  q.link.disconnect();
  assert.equal(q.timers.size, 0);
  assert.equal(q.on.win.message, undefined);
  assert.equal(q.on.iframe.load, undefined);
});

test("YouTubeEmbed (editor, library): the picture until the tap, then the player with an origin-only Referer", () => {
  const React = require("react");
  const { renderToString } = require("react-dom/server");
  const YouTubeEmbed = require("../src/components/youtube-embed.tsx").default;
  const { youtubePlayerUrl } = require("../src/lib/youtube.ts");
  const html = (props) => renderToString(React.createElement(YouTubeEmbed, { id: V, title: "Squat", playLabel: "Play Squat", ...props })).replace(/&amp;/g, "&");
  assert.ok(html({}).startsWith('<div class="relative aspect-video w-full overflow-hidden rounded-xl bg-video-tile"><button'));
  assert.doesNotMatch(html({}), /<iframe/, "no request to the player before the tap");
  assert.match(html({}), /aria-label="Play Squat"/);
  const player = html({ autoplay: true });
  assert.ok(player.includes(`src="${youtubePlayerUrl(V)}"`));
  assert.match(player, /referrerPolicy="strict-origin-when-cross-origin"/i);
  assert.doesNotMatch(player, /enablejsapi|mute=1|controls=0/);
});
