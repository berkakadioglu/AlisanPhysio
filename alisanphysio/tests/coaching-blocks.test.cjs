/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  coachingContent,
  isOptionalLine,
  splitSentences,
  bareLabelOf,
} = require("../src/lib/coaching-blocks.ts");
const { inlineToPlain, parseInline } = require("../src/lib/rich-text.ts");

/** A compact, comparable view of the sections: kind, label key(s) and plain text per block. */
function view(md) {
  const { optional, sections } = coachingContent(md);
  const blocks = (bs) =>
    bs.map((b) =>
      b.type === "list"
        ? { list: b.items.map((i) => inlineToPlain(i.inline)) }
        : { p: b.lines.map((l) => (l.label ? `${l.label} ` : "") + inlineToPlain(l.inline)) },
    );
  return {
    optional,
    sections: sections.map((s) =>
      s.kind === "text"
        ? { kind: "text", blocks: blocks(s.blocks) }
        : s.kind === "pair"
          ? { kind: "pair", parts: s.parts.map((p) => ({ key: p.key, blocks: blocks(p.blocks) })) }
          : { kind: s.kind, key: s.part.key, label: s.part.label, blocks: blocks(s.part.blocks) },
    ),
  };
}

test("optional: Alişan's real spellings turn into the chip and leave the text", () => {
  for (const line of [
    "OPTIONAL!!!",
    "OPTIONAL!!",
    "**OPTIONAL!!!!**",
    "**OPTIONAL!!!!!**",
    "OPTIONALLLLL AHHHHHHHH",
    "optionalllll ahhhhhhhh",
    "- optional gg!!!!",
    "- ***OPTIONAL GG!!!!***",
    "(optional)",
    "Opsiyonel",
    "İsteğe bağlı!",
  ]) {
    assert.equal(isOptionalLine(parseInline(line.replace(/^- /, ""))), true, line);
    const md = `Goal: Improve posture.\n${line}\nCues:\n- Keep the chest tall.`;
    const v = view(md);
    assert.equal(v.optional, true, line);
    assert.deepEqual(
      v.sections.map((s) => s.kind),
      ["goal", "cues"],
      `${line}: the optional line is gone`,
    );
  }
});

test("optional: words that merely start with it stay, and a real sentence after it is kept", () => {
  for (const line of ["Optionally hold for 3 s.", "Optionality matters", "Not optional"]) {
    assert.equal(isOptionalLine(parseInline(line)), false, line);
  }
  const v = view("Optional: add a light band if it feels easy.");
  assert.equal(v.optional, true);
  assert.deepEqual(v.sections, [{ kind: "text", blocks: [{ p: ["Add a light band if it feels easy."] }] }]);
  assert.equal(coachingContent("Keep the chest tall.").optional, false);
  assert.equal(coachingContent(null).optional, false);
});

test("labels: Goal box, Sets × Reps and Tempo paired, How to bullets, boxes, other text as paragraphs", () => {
  const md = [
    "**Goal:** Improve femoral nerve mobility.",
    "**Sets × Reps:** 2 × 15 reps/side",
    "**Tempo:** 2 seconds each direction, without holding the end position.",
    "**Cues / How to Perform:**",
    "Lie on your side with your head comfortably supported.",
    "Keep your pelvis stable.",
    "",
    "Easy reminder: Smooth, not far.",
    "Important: Stop if numbness increases.",
    "Note: Twice a week.",
  ].join("\n");
  assert.deepEqual(view(md).sections, [
    { kind: "goal", key: "goal", label: "Goal", blocks: [{ p: ["Improve femoral nerve mobility."] }] },
    {
      kind: "pair",
      parts: [
        { key: "sets_reps", blocks: [{ p: ["2 × 15 reps/side"] }] },
        { key: "tempo", blocks: [{ p: ["2 seconds each direction, without holding the end position."] }] },
      ],
    },
    {
      kind: "cues",
      key: "cues",
      label: "Cues / How to Perform",
      blocks: [{ list: ["Lie on your side with your head comfortably supported.", "Keep your pelvis stable."] }],
    },
    { kind: "box", key: "reminder", label: "Easy reminder", blocks: [{ p: ["Smooth, not far."] }] },
    { kind: "box", key: "important", label: "Important", blocks: [{ p: ["Stop if numbness increases."] }] },
    { kind: "labeled", key: "note", label: "Note", blocks: [{ p: ["Twice a week."] }] },
  ]);
});

test("a known label alone on its own line WITHOUT a colon is a label too (Alişan writes 'Cues')", () => {
  assert.equal(bareLabelOf(parseInline("Cues"))?.key, "cues");
  assert.equal(bareLabelOf(parseInline("**Cues**"))?.key, "cues");
  assert.equal(bareLabelOf(parseInline("  HOW TO  "))?.key, "cues");
  assert.equal(bareLabelOf(parseInline("Goal"))?.key, "goal");
  assert.equal(bareLabelOf(parseInline("Cues and more")), null);
  assert.equal(bareLabelOf(parseInline("My goal")), null);
  assert.deepEqual(view("Cues\n- Keep your elbow bent to 90°.\n- Gently press the back of your hand into the wall.\n- ").sections, [
    {
      kind: "cues",
      key: "cues",
      label: "Cues",
      blocks: [{ list: ["Keep your elbow bent to 90°.", "Gently press the back of your hand into the wall."] }],
    },
  ]);
  // In a bullet it stays a bullet (labels are text lines only, like everywhere else).
  assert.deepEqual(view("- Cues").sections, [{ kind: "text", blocks: [{ list: ["Cues"] }] }]);
});

test("unlabelled text before the first label stays as written; a blank line ends a Goal", () => {
  const v = view("Warm up first.\n- Two rounds\n\nGoal: Strength.\n\nThen rest a minute.");
  assert.deepEqual(v.sections, [
    { kind: "text", blocks: [{ p: ["Warm up first."] }, { list: ["Two rounds"] }] },
    { kind: "goal", key: "goal", label: "Goal", blocks: [{ p: ["Strength."] }] },
    { kind: "text", blocks: [{ p: ["Then rest a minute."] }] },
  ]);
});

test("How to: text lines become bullets, a fully bold line is a sub-heading, long paragraphs split into sentences", () => {
  const long =
    "Stand facing away from a wall, with your heels about 15–20 cm from the wall. Keep your knees slightly bent throughout the movement. Avoid locking your knees or turning it into a squat.";
  const v = view(`How to:\n**1. Neural Mobility**\nRotate only through the upper back. 6 repetitions each side\n${long}`);
  assert.deepEqual(v.sections, [
    {
      kind: "cues",
      key: "cues",
      label: "How to",
      blocks: [
        { p: ["1. Neural Mobility"] },
        {
          list: [
            "Rotate only through the upper back. 6 repetitions each side",
            "Stand facing away from a wall, with your heels about 15–20 cm from the wall.",
            "Keep your knees slightly bent throughout the movement.",
            "Avoid locking your knees or turning it into a squat.",
          ],
        },
      ],
    },
  ]);
});

test("splitSentences keeps marks, never splits a short line or inside bold", () => {
  const parts = (md) => splitSentences(parseInline(md)).map(inlineToPlain);
  assert.deepEqual(parts("Short one. Two."), ["Short one. Two."]);
  const bold =
    "Keep a **neutral spine. Do not round** the back while you hinge forward slowly and with control, then return to standing by driving through your feet and hips.";
  assert.ok(bold.length > 140, "long enough to be split if the rule allowed it");
  assert.deepEqual(parts(bold), [bold.replace(/\*\*/g, "")]);
  const long =
    "Lie on your back and bring one hip into a comfortable flexed position. Keep the thigh relatively still while you **slowly** straighten the knee. Return under control.";
  const split = splitSentences(parseInline(long));
  assert.equal(split.length, 3);
  assert.equal(split[1].some((n) => n.type === "bold"), true, "bold survives the split");
});

test("Turkish labels and the second Tempo", () => {
  const v = view("Hedef: Kalça kontrolü.\nTempo: 3-1-1\nNasıl yapılır\nDizini kilitleme.\nTempo: yavaş");
  assert.deepEqual(
    v.sections.map((s) => (s.kind === "pair" ? `pair:${s.parts.map((p) => p.key).join("+")}` : `${s.kind}:${s.key ?? ""}`)),
    ["goal:goal", "pair:tempo", "cues:cues", "labeled:tempo"],
  );
});

test("empty input and whitespace give nothing", () => {
  assert.deepEqual(coachingContent("").sections, []);
  assert.deepEqual(coachingContent("  \n\n- \n").sections, []);
  assert.deepEqual(coachingContent("Cues:\n").sections, []);
});
