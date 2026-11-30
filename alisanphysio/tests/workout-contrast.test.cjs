/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Workout mode's colours, computed from the real token values in
// src/app/globals.css (light = :root, dark = :root + .dark) with the WCAG 2
// contrast formula:
// - the Up next countdown button: its filled part (FILL in up-next-card.tsx)
//   against the unfilled button (bg-brand-solid) >= 3:1, and the label drawn
//   twice, >= 4.5:1 over both (brand-solid-fg on the button, FILL's text on
//   the fill);
// - Not yet: brand text on the brand tint >= 4.5:1;
// - the quick tick circle: the empty ring and the filled disc >= 3:1 against
//   the row, the check >= 3:1 on the disc.
// Whatever tokens the classes name, the ratios must hold in both themes.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../src");
const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8").replace(/\r\n/g, "\n");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

/** The `--name: value;` pairs of the first top-level block opened by `selector {`. */
function block(selector) {
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, `${selector} found in globals.css`);
  const end = css.indexOf("\n}", start);
  const body = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
  return new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const ROOT = block(":root");
const DARK = new Map([...ROOT, ...block(".dark")]);
const THEME = block("@theme inline");
const THEMES = { light: ROOT, dark: DARK };

/** A token's colour in a theme, following var(--x) chains. */
function hexOf(theme, token) {
  let value = theme.get(token);
  for (let hops = 0; value && hops < 10; hops++) {
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    if (!ref) break;
    value = theme.get(ref[1]);
  }
  assert.ok(value && /^#[0-9a-f]{6}$|^#[0-9a-f]{3}$/i.test(value), `${token} is a plain hex colour (got ${value})`);
  return value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join("")}` : value;
}

/** The token behind a colour utility: bg-brand-tint → --brand-tint (via @theme), bg-[var(--x)] → --x. */
function tokenOf(utility) {
  const arbitrary = utility.match(/^(?:bg|text|border)-\[var\((--[\w-]+)\)\]$/);
  if (arbitrary) return arbitrary[1];
  const name = utility.replace(/^(?:bg|text|border(?:-\d)?)-/, "");
  const mapped = THEME.get(`--color-${name}`);
  assert.ok(mapped, `--color-${name} is a theme colour (${utility})`);
  const ref = mapped.match(/^var\((--[\w-]+)\)$/);
  assert.ok(ref, `--color-${name} maps to a token`);
  return ref[1];
}

/** The one bg-* and text-* colour utility of a class list. */
function colours(classes) {
  const words = classes.split(/\s+/).filter((w) => !w.includes(":"));
  const pick = (prefix) => {
    const found = words.filter((w) => w.startsWith(prefix) && !/^text-(\[\d|\d|xs|sm|base|lg|xl|center|left|right)/.test(w));
    assert.equal(found.length, 1, `one ${prefix}* colour in "${classes}" (${found.join(", ")})`);
    return tokenOf(found[0]);
  };
  return { bg: pick("bg-"), text: pick("text-") };
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const ratio = (theme, a, b) => Math.round(contrast(hexOf(theme, a), hexOf(theme, b)) * 100) / 100;

test("the WCAG helper: black on white is 21:1, a colour on itself 1:1", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff") * 100) / 100, 21);
  assert.equal(contrast("#5c5a3b", "#5c5a3b"), 1);
  assert.equal(Math.round(contrast("#767676", "#ffffff") * 100) / 100, 4.54);
});

/** A `const NAME = "..."` or `const NAME = \`...\`` class list of a source file (the ${FOCUS} part dropped). */
function constant(src, name) {
  const m = src.match(new RegExp(`const ${name} =\\s*(?:"([^"]*)"|\`([^\`]*)\`)`));
  assert.ok(m, `${name} found`);
  return (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " ");
}

test("the Up next fill: filled vs unfilled >= 3:1, the label >= 4.5:1 over both parts, light and dark", (t) => {
  const src = read("components/workout/up-next-card.tsx");
  const button = colours(constant(src, "SOLID_BUTTON"));
  const fill = colours(constant(src, "FILL"));
  assert.deepEqual(button, { bg: "--brand-solid", text: "--brand-solid-fg" }, "the main button stays the solid ink button");
  assert.match(src, /\$\{FILL\}/, "the fill layer uses FILL");
  for (const [name, theme] of Object.entries(THEMES)) {
    const parts = ratio(theme, fill.bg, button.bg);
    const onFill = ratio(theme, fill.text, fill.bg);
    const onButton = ratio(theme, button.text, button.bg);
    t.diagnostic(`${name}: filled ${hexOf(theme, fill.bg)} vs unfilled ${hexOf(theme, button.bg)} ${parts}:1; label on fill ${onFill}:1; label on button ${onButton}:1`);
    assert.ok(parts >= 3, `${name}: filled vs unfilled ${parts}:1`);
    assert.ok(onFill >= 4.5, `${name}: the fill's label ${onFill}:1`);
    assert.ok(onButton >= 4.5, `${name}: the button's label ${onButton}:1`);
  }
  // The ratios with today's tokens, [filled vs unfilled, label on fill, label on button] (light: ink #111111
  // filling with khaki #c2bb93; dark: off-white #f2f1ec filling with a deeper khaki #8a8660; ink labels on
  // both fills). Round 1b's fill was 2.09:1 light and 1.72:1 dark.
  assert.deepEqual(
    Object.values(THEMES).map((theme) => [ratio(theme, fill.bg, button.bg), ratio(theme, fill.text, fill.bg), ratio(theme, button.text, button.bg)]),
    [
      [9.73, 9.73, 18.88],
      [3.28, 5.09, 16.7],
    ],
  );
});

test("Not yet: brand text on the brand tint >= 4.5:1 in both themes", (t) => {
  const notYet = colours(constant(read("components/workout/up-next-card.tsx"), "NOT_YET_BUTTON"));
  assert.deepEqual(notYet, { bg: "--brand-tint", text: "--brand" });
  for (const [name, theme] of Object.entries(THEMES)) {
    const r = ratio(theme, notYet.text, notYet.bg);
    t.diagnostic(`${name}: Not yet ${r}:1`);
    assert.ok(r >= 4.5, `${name}: ${r}:1`);
  }
});

test("the quick tick circle: ring and disc >= 3:1 against the row, the check >= 3:1 on the disc", (t) => {
  const src = read("components/workout/quick-tick.tsx");
  assert.match(src, /"bg-brand text-background"/);
  assert.match(src, /"border-2 border-muted-foreground"/);
  for (const [name, theme] of Object.entries(THEMES)) {
    // The list is bg-surface; a tinted row is bg-brand-tint.
    for (const row of ["--surface", "--brand-tint"]) {
      const ring = ratio(theme, "--text-muted", row);
      const disc = ratio(theme, "--brand", row);
      t.diagnostic(`${name} on ${row}: ring ${ring}:1, disc ${disc}:1`);
      assert.ok(ring >= 3, `${name}: the empty ring on ${row} ${ring}:1`);
      assert.ok(disc >= 3, `${name}: the filled disc on ${row} ${disc}:1`);
    }
    const check = ratio(theme, "--background", "--brand");
    assert.ok(check >= 3, `${name}: the check on the disc ${check}:1`);
  }
});
