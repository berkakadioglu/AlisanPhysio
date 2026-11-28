/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

// The PDF module reads its fonts relative to the app root.
process.chdir(path.join(__dirname, ".."));

const { parseLines, serializeLines, parseRichText, richTextToPlain, inlineToPlain } = require("../src/lib/rich-text.ts");
const {
  domToLines,
  linesToDom,
  htmlToLines,
  plainTextToLines,
  serializeLinesPreserving,
  editorChange,
} = require("../src/lib/rich-text-dom.ts");
const RichText = require("../src/components/rich-text.tsx").default;
const { pdfRichBlocks } = require("../src/lib/pdf/rich.tsx");
const { fakeDoc, el, fakeParser, parseHtml } = require("./fixtures/fake-dom.cjs");

// ---------------------------------------------------------------------------
// Helpers: one "view" per surface, so the three can be compared line by line.
// ---------------------------------------------------------------------------

const editorRoot = (nodes) => el("div", { contenteditable: "true" }, ...nodes);
const readEditor = (root) => serializeLines(domToLines(root, { collapseWhitespace: false }));
/** What the editor emits for md when nothing was edited (DOM built from md, read back). */
const domRoundTrip = (md) => serializeLinesPreserving(domToLines(editorRoot(linesToDom(parseLines(md), fakeDoc))), md);
const pasteHtml = (html) => serializeLines(htmlToLines(html, fakeParser));
const pastePlain = (text) => serializeLines(plainTextToLines(text));
const panelHtml = (md) => renderToStaticMarkup(React.createElement(RichText, { value: md }));

const textOf = (n) => (n.nodeType === 3 ? n.nodeValue : n.nodeType === 1 ? n.childNodes.map(textOf).join("") : "");
const collapse = (s) => s.replace(/\s+/g, " ").trim();
const isLabelSpan = (n) => n.nodeType === 1 && n.getAttribute("data-rt-label") !== null;
function labelSpans(n, out = []) {
  if (isLabelSpan(n)) out.push(n);
  if (n.nodeType === 1) for (const c of n.childNodes) labelSpans(c, out);
  return out;
}

/** Editor: the DOM the editor builds for md. Labels = their decorated text. */
function editorView(md) {
  const out = [];
  for (const node of linesToDom(parseLines(md), fakeDoc)) {
    if (node.nodeName === "UL") {
      for (const li of node.childNodes) {
        const text = collapse(textOf(li));
        if (text) out.push({ kind: "item", label: null, text });
      }
      continue;
    }
    const text = collapse(textOf(node));
    if (!text) continue;
    const spans = labelSpans(node);
    out.push({ kind: "line", label: spans.length ? spans.map(textOf).join("") : null, text });
  }
  return out;
}

/** Panel: the HTML RichText renders, read back (labels = <strong data-label>). */
function panelView(md) {
  const body = parseHtml(panelHtml(md));
  const root = body.childNodes[0];
  const out = [];
  if (!root) return out;
  for (const block of root.childNodes) {
    if (block.nodeName === "UL") {
      for (const li of block.childNodes) out.push({ kind: "item", label: null, text: collapse(textOf(li)) });
      continue;
    }
    let line = [];
    const flush = () => {
      const label = line.find((n) => n.nodeType === 1 && n.getAttribute("data-label") !== null);
      out.push({ kind: "line", label: label ? textOf(label) : null, text: collapse(line.map(textOf).join("")) });
      line = [];
    };
    for (const n of block.childNodes) {
      if (n.nodeName === "BR") flush();
      else line.push(n);
    }
    flush();
  }
  return out;
}

/** PDF: pdfRichBlocks, the PDF's display model. */
function pdfView(md) {
  const out = [];
  const lineOf = (kind, l) => ({
    kind,
    label: l.label,
    text: collapse((l.label ? `${l.label} ` : "") + inlineToPlain(l.inline)),
  });
  for (const block of pdfRichBlocks(md)) {
    if (block.type === "paragraph") for (const l of block.lines) out.push(lineOf("line", l));
    else for (const l of block.items) out.push(lineOf("item", l));
  }
  return out;
}

/** The editor decorates a BARE label's word only (its colon stays plain so typing after it never
 *  lands in the decoration); everything else must match the panel and the PDF exactly. */
const sameAsDisplay = (editor, display) =>
  editor.map((line, i) => {
    const want = display[i];
    if (want && line.label && want.label && line.label !== want.label && `${line.label}:` === want.label.replace(/\s*:$/, ":")) {
      return { ...line, label: want.label };
    }
    return line;
  });

// ---------------------------------------------------------------------------
// A1 — one label rule for every surface
// ---------------------------------------------------------------------------

test("A1: plain and bold labels display identically, colon included, with a normalized key", () => {
  const expected = { label: "Goal:", labelKey: "goal", inline: [{ type: "text", text: "Improve hip hinge mechanics." }] };
  for (const md of [
    "Goal: Improve hip hinge mechanics.",
    "**Goal:** Improve hip hinge mechanics.",
    "**Goal**: Improve hip hinge mechanics.",
    "**Goal :**  Improve hip hinge mechanics.",
  ]) {
    assert.deepEqual(parseRichText(md)[0].lines[0], expected, md);
    assert.deepEqual(pdfRichBlocks(md)[0].lines[0], parseRichText(md)[0].lines[0], md);
    assert.match(
      panelHtml(md),
      /<p><strong class="font-semibold text-brand" data-label="goal">Goal:<\/strong> Improve hip hinge mechanics\.<\/p>/,
      md,
    );
  }
  // The colon stays in the plain-text view too.
  assert.equal(richTextToPlain("**Goal:** x\nCues:"), "Goal: x\nCues:");
});

test("A1: the label list (EN + TR), case-insensitive, tolerant of × / x, spaces and the colon's position", () => {
  const cases = {
    goal: ["Goal", "GOAL", "Aim", "Hedef", "HEDEF", "Amaç", "AMAÇ"],
    cues: ["Cues", "Cue", "Cues / How to Perform", "Cues/How to perform", "How to", "How to perform", "Instructions", "İpucu", "ipucu", "İpuçları", "IPUÇLARI", "Nasıl yapılır", "NASIL YAPILIR", "Talimat"],
    tempo: ["Tempo", "TEMPO"],
    sets_reps: ["Sets × Reps", "Sets x Reps", "Sets X Reps", "sets×reps", "Sets  ×  Reps", "Set × Tekrar", "Set x tekrar"],
    reminder: ["Easy reminder", "Reminder", "Hatırlatma", "HATIRLATMA"],
    important: ["Important", "Önemli", "ÖNEMLİ"],
    note: ["Note", "Not"],
    frequency: ["Frequency", "Sıklık", "SIKLIK"],
  };
  for (const [key, spellings] of Object.entries(cases)) {
    for (const word of spellings) {
      for (const md of [`${word}: x`, `**${word}:** x`, `**${word}**: x`, `${word} : x`]) {
        const line = parseRichText(md)[0].lines[0];
        assert.equal(line.labelKey, key, md);
        assert.equal(inlineToPlain(line.inline), "x", md);
        assert.match(line.label, /:$/, md);
      }
    }
  }
  // As typed, whitespace collapsed, one colon.
  assert.equal(parseRichText("Sets  ×  Reps : 2 × 15")[0].lines[0].label, "Sets × Reps:");
  assert.equal(parseRichText("**Cues / How to Perform:**")[0].lines[0].label, "Cues / How to Perform:");
});

test("A1: what is NOT a label", () => {
  for (const md of ["My goal: x", "Going down: Neck", "**Going down:** Neck", "Cues", "**Cues**", "xCues: a", "**Goal: improve it**", "Goal - x", "Tempo 3-1-1"]) {
    const line = parseRichText(md)[0].lines[0];
    assert.equal(line.label, null, md);
    assert.equal(line.labelKey, null, md);
  }
  // Labels are only read on text lines, not on bullets.
  assert.equal(parseRichText("- Goal: x")[0].items[0].label, null);
});

test("A1: the editor decorates the same label, colon included when text follows it", () => {
  const nodes = (md) => linesToDom(parseLines(md), fakeDoc)[0].childNodes;
  // Plain label: "Goal:" decorated, the rest plain.
  const plain = nodes("Goal: Improve");
  assert.deepEqual(plain.map((n) => n.nodeName), ["SPAN", "#text"]);
  assert.equal(textOf(plain[0]), "Goal:");
  assert.equal(plain[1].nodeValue, " Improve");
  // Bold label: decorated inside the bold, so it reads back as **Goal:**.
  const bold = nodes("**Goal:** Improve");
  assert.deepEqual(bold.map((n) => n.nodeName), ["STRONG", "#text"]);
  assert.ok(isLabelSpan(bold[0].childNodes[0]));
  assert.equal(textOf(bold[0].childNodes[0]), "Goal:");
  // Bold word, colon outside the bold.
  const outside = nodes("**Goal**: Improve");
  assert.equal(labelSpans({ nodeType: 1, childNodes: outside, getAttribute: () => null }).map(textOf).join(""), "Goal:");
  // A bare label (nothing after it on the line): the word only, so text typed at the end of the
  // line never lands inside the decoration.
  for (const md of ["Cues:", "**Cues:**", "**Cues**:", "GOAL :"]) {
    const line = linesToDom(parseLines(md), fakeDoc)[0];
    const spans = labelSpans(line);
    assert.equal(spans.length, 1, md);
    assert.ok(!textOf(spans[0]).includes(":"), md);
    assert.equal(domRoundTrip(md), md, md);
  }
  // Every label spelling reads back byte for byte.
  for (const md of ["Goal: x", "**Goal:** x", "**Goal**: x", "  Note: indented", "Sets  ×  Reps : 2 × 15", "**Sets × Reps:** 2 × 15", "Goal:**Bold right after**"]) {
    assert.equal(domRoundTrip(md), md, md);
  }
});

// ---------------------------------------------------------------------------
// A2 — empty bullets
// ---------------------------------------------------------------------------

test("A2: the editor never emits empty bullets or trailing blank lines (no more '- a\\n-' after saving)", () => {
  const emitted = (nodes, shown = "") => editorChange(domToLines(editorRoot(nodes)), shown, shown);
  // The reported case: a trailing empty bullet.
  assert.equal(emitted([el("ul", {}, el("li", {}, "a"), el("li", {}, el("br")))]), "- a");
  // An empty bullet in the middle, and trailing blank lines.
  assert.equal(emitted([el("ul", {}, el("li", {}, "a"), el("li", {}, el("br")), el("li", {}, "b"))]), "- a\n- b");
  assert.equal(emitted([el("div", {}, "abc"), el("div", {}, el("br")), el("div", {}, el("br"))]), "abc");
  assert.equal(emitted([el("div", {}, "abc"), el("div", {}, el("br")), el("div", {}, "def")]), "abc\n\ndef");
  // Enter on the last bullet (a new empty one) is not a change yet.
  assert.equal(emitted([el("ul", {}, el("li", {}, "a"), el("li", {}, el("br")))], "- a"), null);
  // Untouched text is never rewritten, even when it holds an empty bullet.
  const legacy = "Cues\n- Keep\n- ";
  assert.equal(editorChange(domToLines(editorRoot(linesToDom(parseLines(legacy), fakeDoc))), legacy, legacy), null);
  // …but the first real edit cleans it.
  const edited = parseLines(legacy);
  edited[1] = { kind: "item", marker: "-", inline: [{ type: "text", text: "Keep it" }] };
  assert.equal(editorChange(edited, legacy, legacy), "Cues\n- Keep it");
});

test("A2: an empty bullet shows nothing in the panel and the PDF alike (also a saved lone '-')", () => {
  for (const md of ["- a\n- \n- b", "- a\n-\n- b", "- a\n- b\n- ", "- a\n- b\n-"]) {
    const panel = panelView(md);
    assert.deepEqual(panel, [
      { kind: "item", label: null, text: "a" },
      { kind: "item", label: null, text: "b" },
    ], md);
    assert.deepEqual(pdfView(md), panel, md);
    assert.equal(parseRichText(md).length, 1, `${md}: one list`);
  }
});

// ---------------------------------------------------------------------------
// A3 — formatting glued to punctuation survives
// ---------------------------------------------------------------------------

test("A3: bold / strike that ends or starts with punctuation glued to a word round-trips", () => {
  const cases = [
    [[el("b", {}, "Sets × Reps:"), "2 × 15"], "**Sets × Reps:**2 × 15"],
    [["Hold ", el("b", {}, "3–5 sn."), "Sonra"], "Hold **3–5 sn.**Sonra"],
    [[el("b", {}, "(optional)"), "text"], "**(optional)**text"],
    [[el("b", {}, "Goal:"), "Improve"], "**Goal:**Improve"],
    [["text", el("b", {}, "(optional)")], "text**(optional)**"],
    [["was ", el("strike", {}, "old."), "new"], "was ~~old.~~new"],
  ];
  for (const [nodes, md] of cases) {
    // The editor keeps the mark (also after the blur rebuild, which is built from this Markdown).
    assert.equal(readEditor(editorRoot([el("div", {}, ...nodes)])), md, md);
    const rebuilt = linesToDom(parseLines(md), fakeDoc)[0];
    assert.ok(JSON.stringify(rebuilt, (k, v) => (k === "attrs" ? undefined : v)).match(/"(STRONG|S)"/), `rebuilt keeps the mark: ${md}`);
    // Text view → the panel shows it formatted, never literal markers.
    assert.doesNotMatch(panelHtml(md), /\*\*|~~/, md);
    assert.match(panelHtml(md), /<strong|<s>/, md);
  }
  // Labels written that way are labels.
  assert.equal(parseRichText("**Goal:**Improve")[0].lines[0].labelKey, "goal");
  assert.equal(parseRichText("**Sets × Reps:**2 × 15")[0].lines[0].labelKey, "sets_reps");
  // Single "*" keeps the strict rule: arithmetic stays literal.
  assert.equal(inlineToPlain(parseLines("2*(3+4)*5")[0].inline), "2*(3+4)*5");
  assert.ok(parseLines("2*(3+4)*5")[0].inline.every((n) => n.type === "text"));
});

// ---------------------------------------------------------------------------
// A4 — numbered lists keep their numbers
// ---------------------------------------------------------------------------

test("A4: pasted numbered lists (Google Docs <ol>, Word numbered paragraphs) keep their step numbers", () => {
  const gdocs =
    '<b style="font-weight:normal;" id="docs-internal-guid-1"><ol style="margin:0">' +
    '<li dir="ltr" style="list-style-type:decimal;" aria-level="1"><p dir="ltr" role="presentation"><span>Lie on your side</span></p></li>' +
    '<li dir="ltr" style="list-style-type:decimal;" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:700;">Rotate</span><span> slowly</span></p></li>' +
    "</ol></b>";
  assert.equal(pasteHtml(gdocs), "1. Lie on your side\n2. **Rotate** slowly");
  assert.equal(pasteHtml('<ol start="3"><li>a</li><li>b</li></ol>'), "3. a\n4. b");

  const word = `<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span><![endif]>Lie on your side<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>2.<span>&nbsp;&nbsp; </span></span><![endif]>Rotate <b>slowly</b><o:p></o:p></p>
<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span>&nbsp; </span></span></span><![endif]>A bullet stays a bullet<o:p></o:p></p>`;
  assert.equal(pasteHtml(word), "1. Lie on your side\n2. Rotate **slowly**\n- A bullet stays a bullet");

  // Numbered lines are text lines on every surface (the number is part of the text).
  const md = "1. Lie on your side\n2. Rotate slowly";
  assert.deepEqual(panelView(md).map((l) => l.text), ["1. Lie on your side", "2. Rotate slowly"]);
  assert.deepEqual(pdfView(md), panelView(md));
  assert.equal(domRoundTrip(md), md);
});

// ---------------------------------------------------------------------------
// A5 — paste hygiene
// ---------------------------------------------------------------------------

test("A5: plain-text paste turns NBSP into spaces and bullet glyphs into '- ' bullets", () => {
  assert.equal(pastePlain("Hold for 3 sec"), "Hold for 3 sec");
  assert.equal(pastePlain("**Goal:** Improve"), "**Goal:** Improve");
  assert.equal(pastePlain("• one\n● two\n▪ three\n◦ four\n\tfive\n•six"), "- one\n- two\n- three\n- four\n- five\n- six");
  assert.equal(pastePlain("Cues\n• Keep the elbow bent"), "Cues\n- Keep the elbow bent");
  // HTML paste: a paragraph that starts with a glyph is a bullet too.
  assert.equal(pasteHtml("<p>Cues</p><p>● Keep the elbow bent</p><p> Press gently</p>"), "Cues\n- Keep the elbow bent\n- Press gently");
  // Dashes and stars keep their meaning; a glyph mid-line is just text.
  assert.equal(pastePlain("- a\n* b\nNeck • Back"), "- a\n* b\nNeck • Back");
});

// ---------------------------------------------------------------------------
// Alişan's October texts: editor, panel and PDF agree
// ---------------------------------------------------------------------------

const SAMPLES = [
  "Goal: Improve neural mobility through the neck, shoulder, and arm.",
  "**Goal:** Improve hip hinge mechanics, hip mobility, lumbopelvic control.",
  "**Sets × Reps:** 2 × 15 reps/side\n**Tempo:** 2 seconds each direction, without holding the end position.\n**Cues / How to Perform:**\nLie on your side with your knees bent to 90°.",
  "Cues\n- Keep your elbow bent to 90° and close to your body.\n- Gently press the back of your hand into the wall.\n- ",
  "**Easy reminder:**\n**Going down:** Neck → Upper Back → Mid Back → Lower Back",
];

test("samples: the editor read-back, the panel HTML and pdfRichBlocks agree", () => {
  const expectedLabels = [["goal"], ["goal"], ["sets_reps", "tempo", "cues"], [], ["reminder"]];
  SAMPLES.forEach((md, i) => {
    // The editor shows the stored text as is (no rewrite on focus/blur)…
    assert.equal(domRoundTrip(md), md, md);
    const panel = panelView(md);
    const pdf = pdfView(md);
    // …and the panel and the PDF show the same lines, labels and text.
    assert.deepEqual(pdf, panel, md);
    assert.deepEqual(sameAsDisplay(editorView(md), panel), panel, md);
    const keys = parseRichText(md).flatMap((b) => (b.type === "paragraph" ? b.lines : b.items)).map((l) => l.labelKey).filter(Boolean);
    assert.deepEqual(keys, expectedLabels[i], md);
  });
  // Spot checks of what Alişan sees.
  assert.deepEqual(panelView(SAMPLES[0])[0], { kind: "line", label: "Goal:", text: "Goal: Improve neural mobility through the neck, shoulder, and arm." });
  assert.deepEqual(panelView(SAMPLES[1])[0], { kind: "line", label: "Goal:", text: "Goal: Improve hip hinge mechanics, hip mobility, lumbopelvic control." });
  assert.equal(panelView(SAMPLES[3]).length, 3, "Cues + two bullets, no empty third");
  assert.deepEqual(panelView(SAMPLES[4])[1], { kind: "line", label: null, text: "Going down: Neck → Upper Back → Mid Back → Lower Back" });
  assert.match(panelHtml(SAMPLES[4]), /<strong class="font-semibold">Going down:<\/strong>/);
});
