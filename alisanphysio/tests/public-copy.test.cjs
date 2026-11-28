/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { MARKETING, pageTitle, priceLabel } = require("../src/lib/marketing-content.ts");
const { fmsCopy } = require("../src/lib/fms-copy.ts");
const { INDEXABLE_PATHS } = require("../src/lib/brand.ts");
const { PUBLIC_PATHS } = require("../src/lib/constants.ts");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

/** Every string in a (nested) value, with its path. */
function strings(value, at = "", out = []) {
  if (typeof value === "string") out.push([at, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => strings(v, `${at}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) strings(v, at ? `${at}.${k}` : k, out);
  return out;
}

test("public copy has no em dashes (en dashes stay in number ranges)", () => {
  const all = [
    ...strings(MARKETING, "MARKETING"),
    ...strings(fmsCopy("en").book, "fms.en.book"),
    ...strings(fmsCopy("tr").book, "fms.tr.book"),
  ];
  assert.ok(all.length > 400, "the content tree was read");
  const dashed = all.filter(([, s]) => s.includes("—"));
  assert.deepEqual(dashed, []);
});

test("titles: the home page is exactly the brand; other public pages are '<Page> | Train with Alisan'", () => {
  assert.deepEqual(MARKETING.metadata.homeTitle, { en: "Train with Alisan", tr: "Train with Alisan" });
  assert.equal(pageTitle(fmsCopy("en").book.pageTitle), "Free call | Train with Alisan");
  assert.equal(pageTitle(fmsCopy("tr").book.pageTitle), "Ücretsiz görüşme | Train with Alisan");
  assert.deepEqual(MARKETING.demo.metadata.title, { en: "Demo | Train with Alisan", tr: "Demo | Train with Alisan" });
  assert.deepEqual(MARKETING.assessment.metaTitle, { en: "Assessment | Train with Alisan", tr: "Değerlendirme | Train with Alisan" });
  for (const [at, title] of [...strings(MARKETING.demo.metadata.title), ...strings(MARKETING.assessment.metaTitle)]) {
    assert.match(title, / \| Train with Alisan$/, at);
  }
  assert.match(read("app/(marketing)/fms/page.tsx"), /pageTitle\(fmsCopy\(lang\)\.book\.pageTitle\)/);
  assert.match(read("app/login/page.tsx"), /title: `Sign in \| \$\{BRAND_NAME\}`/);
});

test("Turkish on the public funnel speaks as 'sen' (home, booking, assessment form)", () => {
  const { hero, plans, how, coach, faq, closing, stickyBar, nav } = MARKETING;
  const tr = [
    ...strings({ hero, plans, how, coach, faq, closing, stickyBar, nav, assessment: MARKETING.assessment }),
    ...strings(fmsCopy("tr").book, "book"),
  ].filter(([at]) => /(^|\.)tr(\.|\[|$)/.test(at) || at.startsWith("book"));
  assert.ok(tr.length > 80, `Turkish strings found: ${tr.length}`);
  // "siz" pronouns, and the polite plural endings (-nız/-niz/-nuz/-nüz, -sınız…) with any
  // case ending ("Adınızı", "Hedeflerinize"),
  // minus ordinary words that merely end that way ("henüz" = yet, "yalnız" = only).
  const ORDINARY = new Set(["henüz", "yalnız", "deniz", "beyaz"]);
  const formalWord = (word) =>
    !ORDINARY.has(word.toLocaleLowerCase("tr")) &&
    (/^(siz|sizin|size|sizi|sizinle|sizden)$/iu.test(word) || /\p{L}(n[ıiuü]z|s[ıiuü]n[ıiuü]z)([ıiuüae]|[ıiuü]n|d[ae]n?|l[ae])?$/iu.test(word));
  const hits = tr.filter(([, s]) => (s.match(/\p{L}+/gu) ?? []).some(formalWord));
  assert.deepEqual(hits, []);
  // Spot checks of the given copy.
  assert.equal(hero.headline.tr[1], "Fizyoterapist koçluğunda.");
  assert.equal(fmsCopy("tr").book.confirm, "Görüşmemi onayla");
  assert.equal(fmsCopy("tr").book.booked, "Görüşmen alındı ✓");
});

test("the hero reads its price from the pricing config", () => {
  const price = priceLabel(MARKETING.pricing.plans[0].price.en);
  assert.equal(price, "CAD 120");
  assert.match(MARKETING.hero.secondaryCta.en, /\{price\}/);
  assert.match(MARKETING.hero.secondaryCta.tr, /\{price\}/);
  assert.equal(MARKETING.pricing.sharedFeatures.length, 5);
});

test("/pricing is a permanent redirect to /#plans and is no longer listed anywhere", async () => {
  const config = require("../next.config.ts").default;
  const redirects = await config.redirects();
  assert.deepEqual(redirects, [{ source: "/pricing", destination: "/#plans", permanent: true }]);
  assert.equal(INDEXABLE_PATHS.includes("/pricing"), false);
  assert.equal(PUBLIC_PATHS.includes("/pricing"), false);
  assert.equal(fs.existsSync(path.join(SRC, "app/(marketing)/pricing")), false);
  for (const link of [...MARKETING.nav.links, ...MARKETING.footer.links]) assert.notEqual(link.href, "/pricing");
});

test("one booking component serves the home page and /fms, on the existing FMS actions", () => {
  const component = read("components/free-call-booking.tsx");
  assert.match(component, /from "@\/app\/\(marketing\)\/fms\/actions"/);
  assert.match(component, /bookFms\(/);
  assert.match(component, /getFmsSlots\(/);
  // The honeypot and the minimum fill time still travel with every submission.
  assert.match(component, /website,/);
  assert.match(component, /started_at: started\.current/);
  assert.match(read("components/marketing-home.tsx"), /<FreeCallBooking lang=\{lang\} \/>/);
  assert.match(read("app/(marketing)/fms/page.tsx"), /<FreeCallBooking lang=\{lang\} variant="page" \/>/);
  assert.equal(fs.existsSync(path.join(SRC, "app/(marketing)/fms/fms-form.tsx")), false);
});
