/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The home page's plan band (components/plan-band.tsx): what the server
// renders before any script runs, and the optional sample-program link.
process.env.NODE_ENV = "production";
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const React = require("react");
const { renderToString } = require("react-dom/server");

const { MARKETING, marketingText, sampleProgramHref } = require("../src/lib/marketing-content.ts");
const { PUBLIC_SAMPLE_TOKEN } = require("../src/lib/brand.ts");
const PlanBand = require("../src/components/plan-band.tsx").default;

const SRC = path.join(__dirname, "../src");

function render(lang, sampleHref) {
  const t = (value) => marketingText(lang, value);
  const { plans } = MARKETING;
  return renderToString(
    React.createElement(PlanBand, {
      label: t(plans.includedLabel),
      items: plans.included.map((item) => ({ id: item.id, title: t(item.title), short: t(item.short), detail: t(item.detail) })),
      sampleHref,
      sampleLabel: t(plans.sampleLink),
    }),
  );
}

const decode = (html) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const tags = (html, pattern) => [...html.matchAll(new RegExp(`<[a-z0-9]+\\b[^>]*${pattern}[^>]*>`, "g"))].map((m) => m[0]);
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

test("sampleProgramHref: /p/<token> while a token is set, nothing while it is empty", () => {
  assert.equal(sampleProgramHref(""), null);
  assert.equal(sampleProgramHref("   "), null);
  assert.equal(sampleProgramHref("k3J9-xQ_2"), "/p/k3J9-xQ_2");
  assert.equal(sampleProgramHref(" abc "), "/p/abc");
  assert.equal(sampleProgramHref("a/b?c"), "/p/a%2Fb%3Fc");
  // Today no sample is chosen, and the home page passes the token through the helper.
  assert.equal(PUBLIC_SAMPLE_TOKEN, "");
  const home = fs.readFileSync(path.join(SRC, "components/marketing-home.tsx"), "utf8");
  assert.match(home, /sampleHref=\{sampleProgramHref\(PUBLIC_SAMPLE_TOKEN\)\}/);
});

test("server HTML: five tabs, the first selected, its detail in the tabpanel (no script needed)", () => {
  for (const lang of ["en", "tr"]) {
    const html = render(lang, null);
    const items = MARKETING.plans.included;
    const tabs = tags(html, 'role="tab"');
    assert.equal(tabs.length, 5, `${lang}: five tabs`);
    assert.deepEqual(tabs.map((tab) => attr(tab, "aria-selected")), ["true", "false", "false", "false", "false"]);
    assert.deepEqual(tabs.map((tab) => attr(tab, "tabindex")), ["0", "-1", "-1", "-1", "-1"]);
    assert.deepEqual(tabs.map((tab) => attr(tab, "id")), items.map((item) => `twa-plan-tab-${item.id}`));
    for (const tab of tabs) assert.equal(attr(tab, "aria-controls"), "twa-plan-panel");
    const [panel] = tags(html, 'role="tabpanel"');
    assert.equal(attr(panel, "aria-labelledby"), "twa-plan-tab-program");
    assert.equal(attr(panel, "id"), "twa-plan-panel");
    const text = decode(html);
    assert.ok(text.includes(`1 / 5 · ${items[0].title[lang]}`), `${lang}: the strip's kicker`);
    for (const item of items) {
      assert.ok(text.includes(item.title[lang]), `${lang}: ${item.id} title`);
      assert.ok(text.includes(item.short[lang]), `${lang}: ${item.id} short line`);
      assert.ok(text.includes(item.detail[lang]), `${lang}: ${item.id} detail (accordion)`);
    }
    assert.ok(text.includes(`aria-label="${MARKETING.plans.includedLabel[lang]}"`), `${lang}: tablist label`);
  }
});

test("server HTML: the phone accordion has one item open and labelled regions", () => {
  const html = render("en", null);
  const buttons = tags(html, "aria-expanded=");
  assert.equal(buttons.length, 5);
  assert.deepEqual(buttons.map((b) => attr(b, "aria-expanded")), ["true", "false", "false", "false", "false"]);
  for (const button of buttons) {
    const controls = attr(button, "aria-controls");
    const [region] = tags(html, `id="${controls}"`);
    assert.ok(region, `${controls} exists`);
    assert.equal(attr(region, "aria-labelledby"), attr(button, "id"));
    assert.equal(/\shidden=""/.test(region), attr(button, "aria-expanded") === "false", `${controls} hidden state`);
  }
});

test("drawings are decorative and rest in their final state until the client plays them", () => {
  const html = render("en", null);
  const art = tags(html, 'class="twa-plan-art ');
  assert.equal(art.length, 10, "five tiles + five accordion items");
  for (const tag of art) assert.equal(attr(tag, "aria-hidden"), "true");
  assert.doesNotMatch(html, /data-twa-play/);
});

test("the sample-program link renders only with a href", () => {
  const without = render("en", null);
  assert.doesNotMatch(without, /twa-plans__sample|href="\/p\//);
  assert.doesNotMatch(decode(without), /See a sample program/);
  for (const lang of ["en", "tr"]) {
    const html = render(lang, sampleProgramHref("tok123"));
    const links = tags(html, 'class="twa-plans__sample"');
    assert.equal(links.length, 2, `${lang}: in the strip and under the accordion`);
    for (const link of links) assert.equal(attr(link, "href"), "/p/tok123");
    assert.ok(decode(html).includes(MARKETING.plans.sampleLink[lang]));
  }
});
