/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  SHARE_TOKEN_RE,
  isShareToken,
  sharePath,
  shareUrl,
  shareMessage,
  whatsappUrl,
  openDayFromParam,
  dayParamFor,
  sharedPageTitle,
} = require("../src/lib/share-link.ts");
const { newShareToken } = require("../src/lib/share-token.ts");
const { parseSharedProgram } = require("../src/lib/shared-program.ts");

const TOKEN = "k7Q2xr9F".repeat(5) + "abc"; // 43 base64url characters

test("tokens: 32 random bytes as base64url (43 characters), never repeating", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const token = newShareToken();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(Buffer.from(token, "base64url").length, 32);
    assert.equal(isShareToken(token), true);
    seen.add(token);
  }
  assert.equal(seen.size, 200);
  assert.equal(isShareToken(TOKEN), true);
  for (const bad of ["", "short", "A".repeat(42), `${"A".repeat(42)}=`, `${"A".repeat(42)}/`, "../etc/passwd", null, 7]) {
    assert.equal(isShareToken(bad), false, String(bad));
  }
  // The database CHECK accepts the same shape (43–128 base64url characters).
  assert.equal(SHARE_TOKEN_RE.source, "^[A-Za-z0-9_-]{43,128}$");
});

test("link: /p/<token> on the canonical origin", () => {
  assert.equal(sharePath(TOKEN), `/p/${TOKEN}`);
  assert.equal(shareUrl(TOKEN), `https://www.trainwithalisan.com/p/${TOKEN}`);
  assert.equal(shareUrl(TOKEN, "http://localhost:3000/"), `http://localhost:3000/p/${TOKEN}`);
});

test("message: the given EN and TR text, month name in the message's language", () => {
  const link = shareUrl(TOKEN);
  assert.equal(
    shareMessage({ lang: "en", firstName: "Berka Kadıoğlu", monthStart: "2026-11-01", title: "November 2026", link }),
    `Hi Berka, your November program is ready. Open it on your phone, the videos play right in the page: ${link}`,
  );
  assert.equal(
    shareMessage({ lang: "tr", firstName: "Ayşe", monthStart: "2026-11-01", title: "Kasım 2026", link }),
    `Selam Ayşe, Kasım programın hazır. Telefonundan aç, videolar sayfanın içinde oynuyor: ${link}`,
  );
  // No first name: no dangling comma or double space.
  assert.equal(
    shareMessage({ lang: "en", firstName: "  ", monthStart: "2026-01-01", title: "x", link }),
    `Hi, your January program is ready. Open it on your phone, the videos play right in the page: ${link}`,
  );
  assert.equal(
    shareMessage({ lang: "tr", firstName: null, monthStart: "2026-08-01", title: "x", link }),
    `Selam, Ağustos programın hazır. Telefonundan aç, videolar sayfanın içinde oynuyor: ${link}`,
  );
  // A catalogue programme has no month: its title instead.
  assert.equal(
    shareMessage({ lang: "en", firstName: null, monthStart: null, title: "Desk worker reset", link }),
    `Hi, the “Desk worker reset” program is ready. Open it on your phone, the videos play right in the page: ${link}`,
  );
  assert.equal(
    shareMessage({ lang: "tr", firstName: null, monthStart: null, title: "Masa başı", link }),
    `Selam, “Masa başı” programı hazır. Telefonundan aç, videolar sayfanın içinde oynuyor: ${link}`,
  );
  for (const lang of ["en", "tr"]) {
    const text = shareMessage({ lang, firstName: "A", monthStart: "2026-11-01", title: "x", link });
    assert.equal(text.includes("—"), false, "no em dash");
  }
});

test("WhatsApp: wa.me with the whole message encoded", () => {
  const text = "Selam Ayşe, Kasım programın hazır: https://www.trainwithalisan.com/p/x?y=1&z=2";
  const url = whatsappUrl(text);
  assert.ok(url.startsWith("https://wa.me/?text="));
  assert.equal(new URL(url).searchParams.get("text"), text);
  assert.equal(url.includes("&z="), false, "the & inside the message is encoded");
});

test("?day=N: 1-based numbers in the URL, never ids; without a usable one the days are shown", () => {
  assert.equal(openDayFromParam("2", 3), 1);
  assert.equal(openDayFromParam("1", 3), 0);
  assert.equal(openDayFromParam(["3", "1"], 3), 2);
  for (const none of [undefined, null, "", "0", "4", "-1", "1.5", "abc", "2abc", "00000000-0000-0000-0000-000000000000"]) {
    assert.equal(openDayFromParam(none, 3), null, String(none));
  }
  assert.equal(openDayFromParam("1", 0), null);
  assert.equal(dayParamFor(0), "1", "an open first day has an address of its own");
  assert.equal(dayParamFor(1), "2");
});

test("page title: '<Month> program | Train with Alisan'", () => {
  assert.equal(sharedPageTitle({ lang: "en", monthStart: "2026-11-01", title: "x" }), "November 2026 program | Train with Alisan");
  assert.equal(sharedPageTitle({ lang: "tr", monthStart: "2026-11-01", title: "x" }), "Kasım 2026 programı | Train with Alisan");
  assert.equal(sharedPageTitle({ lang: "en", monthStart: null, title: "Desk worker reset" }), "Desk worker reset | Train with Alisan");
});

test("RPC result → view model: day order, untitled days, legacy exercises, effective video, nothing else", () => {
  const raw = {
    kind: "client",
    title: "November 2026",
    month_start_date: "2026-11-01",
    notes: "Hey **Berka**",
    first_name: "Berka",
    days: [
      {
        title: "Upper body",
        exercises: [
          { name: "Cat-Cow", sets: 1, reps: "8-12", instructions: "Goal: x", media_url: null, library_video_url: "https://www.youtube.com/watch?v=abcdefghijk" },
          { name: "Row", sets: 3, reps: "10", instructions: null, media_url: "https://youtu.be/zyxwvutsrqp", library_video_url: "https://www.youtube.com/watch?v=abcdefghijk" },
          { name: "Walk", sets: null, reps: "20 min", instructions: null, media_url: "https://vimeo.com/1", library_video_url: null },
        ],
      },
      { title: null, exercises: [{ name: "Breathing", sets: null, reps: null, instructions: null, media_url: null, library_video_url: null }] },
    ],
    ungrouped: [{ name: "Old one", sets: 2, reps: "5", instructions: null, media_url: null, library_video_url: null }],
  };
  const view = parseSharedProgram(raw, "en");
  assert.equal(view.kind, "client");
  assert.equal(view.firstName, "Berka");
  assert.equal(view.monthStart, "2026-11-01");
  assert.deepEqual(view.days.map((d) => d.title), ["Upper body", "Day 2", "Day 3"]);
  const [cat, row, walk] = view.days[0].exercises;
  assert.equal(cat.videoId, "abcdefghijk");
  assert.equal(row.videoId, "zyxwvutsrqp", "the row's own video wins");
  assert.equal(walk.videoId, null);
  assert.equal(walk.externalUrl, "https://vimeo.com/1");
  assert.equal(cat.dose, "1 × 8-12");
  assert.equal(view.days[2].exercises[0].name, "Old one");
  assert.equal(parseSharedProgram(null, "en"), null);
  assert.equal(parseSharedProgram({ kind: "client" }, "en"), null);
  assert.equal(parseSharedProgram("x", "en"), null);
  // Untrusted shapes are coerced, never trusted.
  const odd = parseSharedProgram({ ...raw, days: [{ title: 5, exercises: [{ name: "", sets: "3" }, { name: "Ok", sets: "x" }] }], ungrouped: null }, "tr");
  assert.deepEqual(odd.days.map((d) => d.title), ["1. Gün"]);
  assert.deepEqual(odd.days[0].exercises.map((e) => e.name), ["Ok"]);
  assert.equal(odd.days[0].exercises[0].dose, null);
});
