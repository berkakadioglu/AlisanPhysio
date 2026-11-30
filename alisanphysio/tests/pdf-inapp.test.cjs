/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Hotfix 2: "Save as PDF" in iPad / iPhone in-app browsers (WhatsApp, Gmail,
// Google apps). Apple touch devices never download, never open a window and
// never make a blob: a saved export shows inline in THIS tab.
require("./load-ts.cjs");
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const protocol = require("../src/lib/pdf-export-protocol.ts");
const { createExportWatch } = require("../src/lib/pdf-download.ts");
const { t } = require("../src/lib/i18n.ts");

const SRC = path.join(__dirname, "..", "src");
// CRLF checkouts (Windows, core.autocrlf) read like LF ones.
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "a1b2c3d4e5f60718";

test("the delivery decision: device × state × surface → the action", () => {
  const { exportAction } = protocol;
  // [device, state] → [program, template, share dialog (phone and A4 rows)]
  const table = [
    ["other", "saved", ["download", "download", "download"]],
    ["other", "unsaved", ["snapshot", "snapshot", "download"]],
    ["other", "never-saved", ["snapshot", "snapshot", "save-first"]],
    ["apple-touch", "saved", ["open-inline", "open-inline", "open-inline"]],
    ["apple-touch", "unsaved", ["save-and-open", "save-and-open", "save-and-open"]],
    ["apple-touch", "never-saved", ["save-first", "save-first", "save-first"]],
  ];
  for (const [device, state, actions] of table) {
    ["program", "template", "share"].forEach((surface, i) => {
      assert.equal(exportAction(device, state, surface), actions[i], `${device} × ${state} × ${surface}`);
    });
  }
  // The rule the whole hotfix rests on: nothing on an Apple touch device downloads.
  for (const state of ["saved", "unsaved", "never-saved"]) {
    for (const surface of ["program", "template", "share"]) {
      assert.ok(!["download", "snapshot"].includes(exportAction("apple-touch", state, surface)), `${state} ${surface}`);
    }
  }
  assert.equal(protocol.exportDevice({ platform: "MacIntel", maxTouchPoints: 5 }), "apple-touch", "iPad (reports a Mac)");
  assert.equal(protocol.exportDevice({ platform: "iPhone", maxTouchPoints: 5 }), "apple-touch");
  assert.equal(protocol.exportDevice({ platform: "MacIntel", maxTouchPoints: 0 }), "other", "desktop Safari");
  assert.equal(protocol.exportDevice({ platform: "Win32", maxTouchPoints: 10 }), "other");
  assert.equal(protocol.exportDevice(undefined), "other");
});

test("URLs: only the desktop download asks for download=1; inline keeps the token; the watchdog link has none", () => {
  assert.equal(protocol.savedExportUrl("program", ID, "en", TOKEN), `/admin/export/program/${ID}?lang=en&download=1&token=${TOKEN}`);
  assert.equal(protocol.inlineExportUrl("program", ID, "tr", TOKEN), `/admin/export/program/${ID}?lang=tr&token=${TOKEN}`);
  assert.equal(protocol.inlineExportUrl("template", ID, "en", TOKEN), `/admin/export/template/${ID}?lang=en&token=${TOKEN}`);
  assert.equal(protocol.inlineExportUrl("program", ID, "en", TOKEN, "phone"), `/admin/export/program/${ID}?lang=en&token=${TOKEN}&variant=phone`);
  assert.equal(protocol.fallbackExportUrl("program", ID, "tr"), `/admin/export/program/${ID}?lang=tr`);
  assert.equal(protocol.fallbackExportUrl("program", ID, "en", "phone"), `/admin/export/program/${ID}?lang=en&variant=phone`);
  for (const variant of ["a4", "phone"]) {
    for (const mode of ["program", "template"]) {
      assert.doesNotMatch(protocol.inlineExportUrl(mode, ID, "en", TOKEN, variant), /download/);
      assert.doesNotMatch(protocol.fallbackExportUrl(mode, ID, "en", variant), /download|token/);
    }
  }
  assert.equal(protocol.EXPORT_WATCHDOG_MS, 25_000);
});

/** A browser stand-in for createExportWatch: real (mocked) timers, a cookie jar, a pageshow hook. */
function fakeEnv() {
  const env = {
    jar: "",
    writes: [],
    navigations: [],
    pageshow: null,
    readCookies: () => env.jar,
    writeCookie: (value) => env.writes.push(value),
    navigate: (url) => env.navigations.push(url),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
    now: () => Date.now(),
    onPageShow: (fn) => {
      env.pageshow = fn;
      return () => {
        env.pageshow = null;
      };
    },
  };
  return env;
}

function watchWith(env) {
  const states = [];
  const fails = [];
  const watch = createExportWatch(env, { onChange: (s) => states.push(s), onFail: () => fails.push(true) });
  return { watch, states, fails, last: () => states[states.length - 1] };
}

const START = {
  key: "pdf",
  token: TOKEN,
  url: `/admin/export/program/${ID}?lang=en&token=${TOKEN}`,
  fallback: { href: `/admin/export/program/${ID}?lang=en`, newTab: false },
};

test("watchdog (fake timers): no result after 25 s → the spinner stops and the plain link shows", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const env = fakeEnv();
    const { watch, last, fails } = watchWith(env);
    watch.start(START);
    assert.deepEqual(env.navigations, [START.url], "the navigation starts at once (inside the tap)");
    assert.deepEqual(last(), { phase: "waiting", key: "pdf" });
    mock.timers.tick(24_750);
    assert.equal(last().phase, "waiting", "still waiting just before 25 s");
    mock.timers.tick(250);
    assert.deepEqual(last(), { phase: "stalled", key: "pdf", fallback: START.fallback });
    // A late "fail" still reports (the link would fail too), and clears the link.
    env.jar = `pdf-export-${TOKEN}=fail`;
    mock.timers.tick(250);
    assert.deepEqual(last(), { phase: "idle" });
    assert.equal(fails.length, 1);
    watch.dispose();
  } finally {
    mock.timers.reset();
  }
});

test("watchdog: a result before 25 s ends the wait (ok quietly, fail with the red toast) and clears the cookie", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const env = fakeEnv();
    const { watch, states, fails, last } = watchWith(env);
    watch.start(START);
    mock.timers.tick(2_000);
    env.jar = `a=1; pdf-export-${TOKEN}=ok`;
    mock.timers.tick(250);
    assert.deepEqual(last(), { phase: "idle" });
    assert.equal(fails.length, 0);
    assert.match(env.writes.at(-1), new RegExp(`^pdf-export-${TOKEN}=; Max-Age=0; Path=/$`));
    mock.timers.tick(60_000);
    assert.ok(!states.some((s) => s.phase === "stalled"), "no link after a result");

    const second = "b1b2c3d4e5f60718";
    watch.start({ ...START, token: second });
    env.jar = `pdf-export-${second}=fail`;
    mock.timers.tick(250);
    assert.deepEqual(last(), { phase: "idle" });
    assert.equal(fails.length, 1, "the failure reaches the red toast");
    watch.dispose();
  } finally {
    mock.timers.reset();
  }
});

test("watchdog: polling gives up at 90 s but the link stays; a new start replaces the old wait", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const env = fakeEnv();
    const { watch, last } = watchWith(env);
    watch.start(START);
    mock.timers.tick(90_000);
    assert.equal(last().phase, "stalled");
    env.jar = `pdf-export-${TOKEN}=ok`;
    mock.timers.tick(5_000);
    assert.equal(last().phase, "stalled", "no polling after 90 s");

    watch.start({ ...START, key: "phone", token: "c1c2c3d4e5f60718" });
    assert.deepEqual(last(), { phase: "waiting", key: "phone" });
    watch.dismiss();
    assert.deepEqual(last(), { phase: "idle" });
    watch.dispose();
  } finally {
    mock.timers.reset();
  }
});

test("pageshow from the back-forward cache clears any pending export: no button still spins", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  try {
    const env = fakeEnv();
    const { watch, last, states } = watchWith(env);
    watch.start(START);
    env.pageshow(false); // a normal load: nothing to clear
    assert.equal(last().phase, "waiting");
    env.pageshow(true); // Back from the PDF viewer, page restored from the cache
    assert.deepEqual(last(), { phase: "idle" });
    const count = states.length;
    mock.timers.tick(30_000);
    assert.equal(states.length, count, "the restored page has no watchdog left running");

    watch.start(START);
    mock.timers.tick(25_000);
    assert.equal(last().phase, "stalled");
    env.pageshow(true);
    assert.deepEqual(last(), { phase: "idle" }, "the watchdog link goes too");
    watch.dispose();
    assert.equal(env.pageshow, null, "dispose unsubscribes");
  } finally {
    mock.timers.reset();
  }
});

/** The text of `name`'s body in `src` (up to the next line that closes a two-space block). */
function body(src, name) {
  const start = src.indexOf(name);
  assert.ok(start >= 0, `${name} exists`);
  return src.slice(start, src.indexOf("\n  }\n", start));
}

test("source: the Apple touch path never opens a window, never makes a blob, never asks for download=1", () => {
  const button = read("components/program-export-button.tsx");
  const dialog = read("app/admin/share-dialog.tsx");
  const hook = read("components/use-export-watch.ts");
  const lib = read("lib/pdf-download.ts");
  for (const [rel, src] of [["button", button], ["share dialog", dialog], ["hook", hook], ["pdf-download", lib]]) {
    assert.doesNotMatch(src, /window\.open\(/, `${rel}: no window.open`);
    assert.doesNotMatch(src, /openPendingWindow|showBlobIn|openBlobInNewTab/, `${rel}: the pending-window and blob-tab paths are gone`);
    assert.doesNotMatch(src, /download=1|download: "1"/, `${rel}: download=1 only comes from savedExportUrl`);
  }
  for (const src of [button, dialog, hook]) assert.doesNotMatch(src, /createObjectURL/);
  // The one object URL left is the desktop snapshot download, and only "snapshot" reaches it.
  assert.equal(lib.match(/createObjectURL/g).length, 1);
  assert.match(body(lib, "export function downloadBlob("), /createObjectURL/);
  assert.equal(button.match(/downloadBlob\(/g).length, 1);
  assert.match(body(button, "async function exportSnapshot("), /downloadBlob\(/);
  assert.match(button, /case "snapshot":\s*\n?\s*void exportSnapshot\(/);
  // The attachment URL is chosen only for the desktop "download" action.
  for (const src of [body(button, "function startSaved("), body(dialog, "function startSaved(")]) {
    assert.match(src, /action === "open-inline"\s*\?\s*inlineExportUrl\([^)]*\)\s*:\s*savedExportUrl\(/);
    assert.match(src, /newTab: action !== "open-inline"/, "the watchdog link stays in this tab on Apple touch devices");
    assert.doesNotMatch(src, /await|fetch\(/, "a navigation inside the tap");
  }
  // Every surface decides with the one function.
  assert.match(button, /exportAction\(/);
  assert.match(dialog, /exportAction\(/);
});

test("source: Save and open PDF runs the editor's own save, then opens only a clean, committed record", () => {
  const editor = read("app/admin/program-editor.tsx");
  const header = read("app/admin/editor/editor-header.tsx");
  const button = read("components/program-export-button.tsx");
  const saveForPdf = body(editor, "async function saveForPdf(");
  assert.match(saveForPdf, /await onSave\(\{ refresh: false \}\)/, "the Save button's code");
  // WebKit cancels the page's fetches when the PDF navigation starts, and Next
  // answers a cancelled router.refresh() by reloading the page (which cancels
  // the PDF): the save that opens the PDF does not refresh.
  assert.match(body(editor, "async function afterSave("), /if \(refresh\) startRefresh\(\(\) => router\.refresh\(\)\);/);
  // …and no PDF starts while a save or its refresh runs.
  assert.match(editor, /pdfBlocked=\{saving \|\| firstSaveLock \|\| refreshing\}/);
  assert.match(header, /disabled=\{pdfBlocked\}/);
  assert.match(button, /disabled=\{busy \|\| props\.disabled\}/);
  assert.match(saveForPdf, /await afterCommit\(\)/, "the leave guard sees the saved state first");
  assert.match(saveForPdf, /latest\.current\.snapshot === latest\.current\.savedSnapshot/);
  assert.match(header, /save=\{saveForPdf\}/);
  assert.match(editor, /saveForPdf=\{saveForPdf\}/);
  const saveAndOpen = body(button, "async function saveAndOpen(");
  assert.match(saveAndOpen, /await props\.save\(\)/);
  assert.match(saveAndOpen, /startSaved\("open-inline"/);
  // The editor's leave guard only listens for unloads while there are unsaved edits.
  assert.match(read("app/admin/editor/use-dirty.ts"), /if \(!dirty\) return;\s*\/\/[^\n]*\n[^\n]*\n\s*function onBeforeUnload/);
});

test("the client link page's PDF links are plain links that never ask for download=1", () => {
  const page = read("app/p/[token]/page.tsx");
  const href = /const pdfHref = [^\n]+/.exec(page)[0];
  assert.doesNotMatch(href, /download/);
  assert.doesNotMatch(page, /\sdownload[\s=>]/, "no download attribute on the anchors");
  assert.doesNotMatch(read("app/p/[token]/pdf/route.ts"), /searchParams\.get\("download"\)/);
});

test("the client link page's PDF route answers INLINE with the file name (in-app browsers drop attachments)", async () => {
  // The PDF fonts are read relative to the app root (as in the deployed function).
  process.chdir(path.join(__dirname, ".."));
  const Module = require("node:module");
  const program = {
    kind: "client",
    title: "November 2026",
    monthStart: "2026-11-01",
    notes: null,
    firstName: "Deniz",
    days: [{ title: "Upper body", exercises: [{ name: "Wall slides", sets: 2, reps: "10", instructions: "Goal: control", videoId: null }] }],
  };
  // Only the database read is faked; the route, the render and the headers are real.
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/shared-program-server") return { loadSharedProgram: async (token) => (token === "good-token" ? program : null) };
    return original.call(this, request, parent, main);
  };
  let GET;
  try {
    const route = path.join(SRC, "app", "p", "[token]", "pdf", "route.ts");
    delete require.cache[require.resolve(route)];
    ({ GET } = require(route));
  } finally {
    Module._load = original;
  }
  const get = (token, query) => GET(new Request(`http://localhost/p/${token}/pdf?${query}`), { params: Promise.resolve({ token }) });

  for (const [query, name] of [
    ["format=phone&lang=en", "Train with Alisan - Deniz - November 2026 (Phone).pdf"],
    ["format=a4&lang=tr", "Train with Alisan - Deniz - Kasım 2026.pdf"],
  ]) {
    const res = await get("good-token", query);
    assert.equal(res.status, 200, query);
    assert.equal(res.headers.get("content-type"), "application/pdf");
    const disposition = res.headers.get("content-disposition");
    assert.match(disposition, /^inline; filename="/, `${query}: inline, never an attachment`);
    assert.equal(protocol.filenameFromDisposition(disposition), name, `${query}: the file name is kept`);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("set-cookie"), null);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
  }
  assert.equal((await get("gone-token", "format=phone&lang=en")).status, 404, "an off or unknown link still answers 404");
});

test("strings: EN and TR for the in-app browser path", () => {
  const strings = {
    "export.opening": ["Opening…", "Açılıyor…"],
    "export.saveAndOpen": ["Save and open PDF", "Kaydet ve PDF'i aç"],
    "export.saveFirst": ["Save first to open the PDF.", "PDF'i açmak için önce kaydedin."],
    "export.fallback": ["Didn't open? Open the PDF", "Açılmadı mı? PDF'i aç"],
  };
  for (const [key, [en, tr]] of Object.entries(strings)) {
    assert.equal(t("en", key), en, key);
    assert.equal(t("tr", key), tr, key);
  }
  for (const gone of ["export.preparing", "export.ready"]) {
    assert.doesNotMatch(read("lib/i18n.ts"), new RegExp(`"${gone.replace(".", "\\.")}"`), `${gone} is unused now`);
  }
});
