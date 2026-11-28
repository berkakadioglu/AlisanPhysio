/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The PDF fonts are read relative to the app root (as in the deployed function).
process.chdir(path.join(__dirname, ".."));

const { phonePlan, renderPhonePdf, doseFontSize } = require("../src/lib/pdf/phone-pdf.tsx");
const { renderProgramPdf } = require("../src/lib/pdf/program-pdf.tsx");
const { pdfFileName } = require("../src/lib/pdf/file-name.ts");
const { savedExportUrl } = require("../src/lib/pdf-export-protocol.ts");
const { registerPdfFonts } = require("../src/lib/pdf/fonts.ts");
const { preparePdfFonts } = require("../src/lib/pdf/pdf-text.ts");

const THUMB = `data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname, "fixtures", "thumb.jpg")).toString("base64")}`;
const LINK = "https://www.trainwithalisan.com/p/k7Q2xr9Fk7Q2xr9Fk7Q2xr9Fk7Q2xr9Fk7Q2xr9Fabc";

const ex = (name, extra = {}) => ({ name, sets: 3, reps: "8-12 reps", instructions: null, videoId: null, thumb: null, ...extra });
const DOC = {
  title: "November 2026",
  notes: "Hey Berka!\n\nTwice a **week** is a great start.",
  monthStart: "2026-11-01",
  clientName: "Berka Kadıoğlu",
  days: [
    {
      title: "Upper body",
      exercises: [
        ex("Brachial Plexus Nerve Glide", {
          videoId: "abcdefghijk",
          thumb: THUMB,
          instructions: "**Goal:** Improve neural mobility.\n**Sets × Reps:** 1 × 12\n**Tempo:** 2 s each way\nCues\n- Move slowly.\n- Keep the shoulder relaxed.\nImportant: Stop if tingling increases.",
        }),
        ex("Seated Cable Row", { instructions: "Goal: Posture.\nOPTIONAL!!!" }),
        ex("Child’s Pose", { sets: null, reps: "30–45 sec" }),
      ],
    },
    { title: null, exercises: [ex("Hip Thrust"), ex("Leg Curl", { videoId: "zyxwvutsrqp" })] },
  ],
};

const pageCount = (buf) => (buf.toString("latin1").match(/\/Type \/Page\b/g) || []).length;
/** The PDF's objects by number (pdfkit writes plain dictionaries around its streams). */
function pdfObjects(buf) {
  const map = new Map();
  for (const m of buf.toString("latin1").matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) map.set(Number(m[1]), m[2]);
  return map;
}
/** Every page's link annotations, in page order: { uri, dest, w, h }. */
function pageLinks(buf) {
  const objs = pdfObjects(buf);
  const root = [...objs.values()].find((o) => /\/Type \/Pages\b/.test(o));
  const kids = [...root.match(/\/Kids \[([^\]]*)\]/)[1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  return kids.map((k) => {
    const annots = objs.get(k).match(/\/Annots \[([^\]]*)\]/);
    if (!annots) return [];
    return [...annots[1].matchAll(/(\d+) 0 R/g)].map((m) => {
      const a = objs.get(Number(m[1]));
      // The action is an indirect object (/A n 0 R): /URI for web links, /D for GoTo.
      const ref = a.match(/\/A (\d+) 0 R/);
      const action = ref ? objs.get(Number(ref[1])) : a;
      const [x0, y0, x1, y1] = a.match(/\/Rect \[([^\]]*)\]/)[1].trim().split(/\s+/).map(Number);
      return { uri: action.match(/\/URI \(([^)]*)\)/)?.[1] ?? null, dest: action.match(/\/D \(([^)]*)\)/)?.[1] ?? null, w: x1 - x0, h: y1 - y0 };
    });
  });
}
/** The "Open the online version" button: the cover's one link to the private link. */
function onlineButtons(buf) {
  return pageLinks(buf).map((links, page) => links.filter((l) => l.uri === LINK).map((l) => ({ ...l, page })));
}

/** [width, height] of every page's MediaBox, in order. */
const mediaBoxes = (buf) =>
  [...buf.toString("latin1").matchAll(/\/MediaBox \[([\d.\s-]+)\]/g)].map((m) => m[1].trim().split(/\s+/).map(Number)).map(([x0, y0, x1, y1]) => [x1 - x0, y1 - y0]);

test("plan: cover, notes, then one page per exercise; Back / Next / Next day; numbers without a total", () => {
  const plan = phonePlan(DOC, "en");
  assert.deepEqual(plan.dayTitles, ["Upper body", "Day 2"]);
  assert.equal(plan.notesPage, 2);
  assert.deepEqual(plan.pages.map((p) => p.page), [3, 4, 5, 6, 7]);
  assert.equal(plan.total, 7);
  assert.deepEqual(plan.pages.map((p) => p.anchor), ["ex-0-0", "ex-0-1", "ex-0-2", "ex-1-0", "ex-1-1"]);
  assert.deepEqual(plan.pages.map((p) => p.back), [null, "ex-0-0", "ex-0-1", null, "ex-1-0"]);
  assert.deepEqual(plan.pages.map((p) => p.next?.text ?? null), [
    "Next: Seated Cable Row",
    "Next: Child’s Pose",
    "Next day: Day 2",
    "Next: Leg Curl",
    null,
  ]);
  assert.deepEqual(plan.pages.map((p) => p.next?.anchor ?? null), ["ex-0-1", "ex-0-2", "day-1", "ex-1-1", null]);
  const tr = phonePlan({ ...DOC, notes: "  " }, "tr");
  assert.equal(tr.notesPage, null);
  assert.equal(tr.pages[0].page, 2, "without notes the exercises start on page 2");
  assert.equal(tr.pages[2].next.text, "Sonraki gün: 2. Gün");
});

test("dose chip stays on one line: the font shrinks for a long prescription", () => {
  assert.equal(doseFontSize("3 sets × 8–12 reps"), 13);
  const long = "1 set × 8 Reps Each Side, 3–5 sec hold at the end range, slow return to start";
  assert.ok(doseFontSize(long) < 13 && doseFontSize(long) >= 10);
});

test("phone PDF: 390 pt pages, auto height, one exercise per page, contents + Back/Next links, link line", async () => {
  const buf = await renderPhonePdf(DOC, "en");
  assert.equal(pageCount(buf), 7);
  const boxes = mediaBoxes(buf);
  assert.equal(boxes.length, 7);
  for (const [w] of boxes) assert.equal(Math.round(w), 390);
  assert.ok(new Set(boxes.map(([, h]) => Math.round(h))).size > 2, "heights follow the content");
  assert.ok(boxes[0][1] >= 844 - 1, "the cover is at least a phone screen tall");
  const s = buf.toString("latin1");
  for (const dest of ["contents", "notes", "day-0", "day-1", "ex-0-1", "ex-1-1"]) {
    assert.ok(s.includes(`(${dest})`), `named destination ${dest}`);
  }
  assert.deepEqual(onlineButtons(buf).flat(), [], "no online button without a share URL");
  assert.equal(s.includes(LINK), false);
  assert.ok(s.includes("/URI (https://www.youtube.com/watch?v=abcdefghijk)"), "the video tile links to YouTube");

  const shared = await renderPhonePdf({ ...DOC, shareUrl: LINK }, "en");
  const buttons = onlineButtons(shared);
  assert.equal(buttons[0].length, 1, "one online button on the cover");
  assert.ok(buttons[0][0].h >= 44, `the button is at least 44 pt tall (${buttons[0][0].h})`);
  assert.ok(Math.abs(buttons[0][0].w - (390 - 44)) < 1, `full text width (${buttons[0][0].w})`);
  assert.deepEqual(buttons.slice(1).flat(), [], "only on the cover");
  // The token only lives in that one annotation: it is never printed as text.
  assert.equal(shared.toString("latin1").split(LINK).length - 1, 1);
  assert.equal(pageCount(shared), 7);
});

test("phone PDF without notes or videos, in Turkish, still renders (and stays one page per exercise)", async () => {
  const doc = { ...DOC, notes: null, days: [{ title: "Gün", exercises: [ex("Squat", { instructions: "Hedef: Güç.\nNasıl yapılır\nDizini kilitleme." })] }] };
  const buf = await renderPhonePdf(doc, "tr");
  assert.equal(pageCount(buf), 2);
});

test("A4: the online button is on the cover only with a link (no QR, no printed link); the page count does not change", async () => {
  registerPdfFonts();
  await preparePdfFonts();
  const plain = await renderProgramPdf(DOC, "en");
  const shared = await renderProgramPdf({ ...DOC, shareUrl: LINK }, "en");
  assert.equal(plain.toString("latin1").includes(LINK), false);
  assert.deepEqual(onlineButtons(plain).flat(), []);
  const buttons = onlineButtons(shared);
  assert.equal(buttons[0].length, 1, "one online button on the cover");
  assert.ok(buttons[0][0].h >= 44, `at least 44 pt tall (${buttons[0][0].h})`);
  assert.ok(buttons[0][0].w > 400, `full text width (${buttons[0][0].w})`);
  assert.deepEqual(buttons.slice(1).flat(), [], "only on the cover");
  assert.equal(shared.toString("latin1").split(LINK).length - 1, 1, "the link appears only in the annotation");
  assert.equal(pageCount(shared), pageCount(plain));
  // The optional line is not printed; the exercise gets the OPTIONAL pill instead (fonts are subset, so check sizes).
  assert.ok(shared.length > plain.length);
});

test("no QR code anywhere, no QR libraries, and the raw link is never drawn as text", () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  assert.equal(fs.existsSync(path.join(__dirname, "../src/lib/qr.ts")), false);
  const pkg = JSON.parse(read("package.json"));
  for (const dep of ["qrcode", "@types/qrcode", "jsqr"]) {
    assert.equal(dep in { ...pkg.dependencies, ...pkg.devDependencies }, false, dep);
  }
  for (const rel of ["src/lib/pdf/program-pdf.tsx", "src/lib/pdf/phone-pdf.tsx"]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\bqr|QR\b|displayLink/, rel);
    // The link is only ever an annotation target (src=…), never a text child.
    assert.doesNotMatch(src, />\s*\{(?:doc\.shareUrl|url)\}\s*</, rel);
    assert.match(src, /<OnlineButton url=\{doc\.shareUrl\}/, rel);
  }
  const button = read("src/lib/pdf/online-button.tsx");
  assert.match(button, /t\(lang, "pdf\.openOnline"\)/);
  assert.doesNotMatch(button, />\s*\{url\}\s*</, "the button never prints its URL");
  assert.match(button, /<Link src=\{url\}/, "the URL is the link target");
  const { t } = require("../src/lib/i18n.ts");
  assert.equal(t("en", "pdf.openOnline"), "Open the online version →");
  assert.equal(t("tr", "pdf.openOnline"), "Online versiyonu aç →");
});

test("downloads: phone variant file names and URLs", () => {
  assert.equal(
    pdfFileName({ kind: "client", lang: "en", firstName: "Berka", monthStart: "2026-11-01", variant: "phone" }).unicode,
    "Train with Alisan - Berka - November 2026 (Phone).pdf",
  );
  assert.equal(
    pdfFileName({ kind: "client", lang: "tr", firstName: "Berka", monthStart: "2026-11-01", variant: "phone" }).unicode,
    "Train with Alisan - Berka - Kasım 2026 (Telefon).pdf",
  );
  assert.equal(savedExportUrl("program", "abc", "en", "tok12345"), "/admin/export/program/abc?lang=en&download=1&token=tok12345");
  assert.equal(
    savedExportUrl("program", "abc", "tr", "tok12345", "phone"),
    "/admin/export/program/abc?lang=tr&download=1&token=tok12345&variant=phone",
  );
});
