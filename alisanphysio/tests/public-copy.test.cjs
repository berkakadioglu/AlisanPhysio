/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { MARKETING, pageTitle, priceLabel, marketingTemplate, visibleFaqItems } = require("../src/lib/marketing-content.ts");
const { fmsCopy } = require("../src/lib/fms-copy.ts");
const { INDEXABLE_PATHS, SOCIAL_LINKS, PRIVACY_CONTACT } = require("../src/lib/brand.ts");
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
  assert.equal(pageTitle(MARKETING.privacy.page.en), "Privacy | Train with Alisan");
  assert.equal(pageTitle(MARKETING.privacy.page.tr), "Gizlilik | Train with Alisan");
  for (const [at, title] of [...strings(MARKETING.demo.metadata.title), ...strings(MARKETING.assessment.metaTitle)]) {
    assert.match(title, / \| Train with Alisan$/, at);
  }
  assert.match(read("app/(marketing)/privacy/page.tsx"), /pageTitle\(marketingText\(lang, MARKETING\.privacy\.page\)\)/);
  assert.match(read("app/(marketing)/fms/page.tsx"), /pageTitle\(fmsCopy\(lang\)\.book\.pageTitle\)/);
  assert.match(read("app/login/page.tsx"), /title: `Sign in \| \$\{BRAND_NAME\}`/);
});

test("Turkish on the public funnel speaks as 'sen' (home, booking, assessment form)", () => {
  const { hero, plans, coach, faq, closing, stickyBar, nav, footer, privacy } = MARKETING;
  const tr = [
    ...strings({ hero, plans, coach, faq, closing, stickyBar, nav, footer, privacy, assessment: MARKETING.assessment }),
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

test("the hero price line reads its price from the pricing config", () => {
  const price = priceLabel(MARKETING.pricing.plans[0].price.en);
  assert.equal(price, "CAD 120");
  assert.match(MARKETING.hero.priceLine.en, /\{price\}/);
  assert.match(MARKETING.hero.priceLine.tr, /\{price\}/);
  assert.equal(marketingTemplate(MARKETING.hero.priceLine.en, { price }), "CAD 120 / month · one plan");
  assert.equal(marketingTemplate(MARKETING.hero.priceLine.tr, { price }), "Aylık CAD 120 · tek plan");
  assert.equal("secondaryCta" in MARKETING.hero, false, "the 'Plans from' button is gone");
});

test("the monthly card lists the five en-CA features (no supplement-plan claim)", () => {
  assert.deepEqual(
    MARKETING.pricing.sharedFeatures.map((f) => f.en),
    [
      "Personalized program, updated monthly",
      "Exercise videos in the app",
      "Nutrition guidance",
      "Weekday messages, replies within 24 h",
      "Monthly review",
    ],
  );
  for (const [at, s] of strings(MARKETING.pricing.sharedFeatures)) {
    assert.doesNotMatch(s, /supplement|takviye/i, at);
  }
  assert.deepEqual(MARKETING.plans.title, {
    en: ["One plan.", "Your first call is free."],
    tr: ["Tek plan.", "İlk görüşmen ücretsiz."],
  });
  assert.equal(MARKETING.plans.afterSteps.length, 3);
  assert.equal("intro" in MARKETING.plans, false, "the Intro call card is gone");
});

test("the public funnel uses Canadian spelling: program, personalized (home, /privacy, booking, assessment)", () => {
  // The demo is sample dashboard copy and keeps the dashboard's wording.
  const { hero, plans, coach, faq, closing, stickyBar, nav, footer, privacy, pricing, assessment } = MARKETING;
  const en = [
    ...strings({ hero, plans, coach, faq, closing, stickyBar, nav, footer, privacy, pricing, assessment }),
    ...strings({ en: fmsCopy("en").book }, "booking"),
  ].filter(([at]) => /(^|\.)en(\.|\[|$)/.test(at));
  assert.ok(en.length > 60, `English strings found: ${en.length}`);
  assert.deepEqual(en.filter(([, s]) => /programme|personalis/i.test(s)), []);
});

test("navigation: Your coach · Plan · Questions, no Demo link; /demo is not indexed", () => {
  assert.deepEqual(MARKETING.nav.links.map((l) => l.href), ["/#coach", "/#plans", "/#faq"]);
  assert.deepEqual(MARKETING.nav.links.map((l) => l.label.en), ["Your coach", "Plan", "Questions"]);
  assert.deepEqual(MARKETING.footer.links.map((l) => l.href), ["/#plans", "/#book", "/login", "/privacy"]);
  for (const [at, s] of strings({ nav: MARKETING.nav, footer: MARKETING.footer, hero: MARKETING.hero, plans: MARKETING.plans })) {
    assert.notEqual(s, "/demo", at);
  }
  assert.equal(INDEXABLE_PATHS.includes("/demo"), false);
  assert.equal(PUBLIC_PATHS.includes("/demo"), true, "the demo stays reachable by URL");
  assert.match(read("app/(marketing)/demo/page.tsx"), /robots: \{ index: false, follow: false \}/);
});

test("/privacy is a public, indexed page", () => {
  assert.equal(INDEXABLE_PATHS.includes("/privacy"), true);
  assert.equal(PUBLIC_PATHS.includes("/privacy"), true);
  assert.equal(typeof PRIVACY_CONTACT, "string");
  // Covers: what is collected, why, where, who sees it, how long, deletion.
  assert.equal(MARKETING.privacy.sections.length, 6);
});

test("Turkish public copy says 'görüşme', never 'Randevu al'", () => {
  const all = [...strings(MARKETING, "MARKETING"), ...strings(fmsCopy("tr").book, "fms.tr.book")];
  assert.deepEqual(all.filter(([at, s]) => !at.startsWith("MARKETING.demo") && /randevu al/i.test(s)), []);
  assert.equal(MARKETING.stickyBar.cta.tr, "Görüşme al");
  assert.equal(MARKETING.stickyBar.text.en, "Free 30-min call");
  assert.equal(MARKETING.stickyBar.text.tr, "Ücretsiz 30 dk görüşme");
});

test("questions: six items, the unanswered ones are pending and hidden", () => {
  assert.equal(MARKETING.faq.items.length, 6);
  const pending = MARKETING.faq.items.filter((item) => item.pending).map((item) => item.question.en);
  assert.deepEqual(pending, ["How do I pay?", "Can I cancel?"]);
  assert.equal(visibleFaqItems(MARKETING.faq.items).length, 4);
  // A pending item becomes visible once it has answers in both languages.
  const answered = { question: { en: "Q", tr: "S" }, answer: { en: "A", tr: "C" }, pending: false };
  assert.equal(visibleFaqItems([...MARKETING.faq.items, answered]).length, 5);
});

test("content Alişan has not delivered yet is empty, not placeholder text", () => {
  assert.equal(MARKETING.hero.videoId, "");
  assert.equal(MARKETING.hero.previewLoop, "");
  assert.equal(MARKETING.coach.portrait, "");
  assert.deepEqual(MARKETING.coach.approach, { en: "", tr: "" });
  assert.deepEqual(Object.keys(SOCIAL_LINKS).sort(), ["instagram", "whatsapp", "youtube"]);
  // No silhouette artwork anywhere.
  assert.equal(fs.existsSync(path.join(__dirname, "../public/media/alisan-portrait.svg")), false);
});

test("the coach section is structured data with the corrected Seneca wording", () => {
  const { coach, hero } = MARKETING;
  assert.equal(coach.stats.length, 3);
  assert.deepEqual(coach.stats.map((s) => s.value.en), ["BSc", "50+", "EN · TR"]);
  assert.equal(coach.timeline.length, 4);
  assert.deepEqual(coach.timeline.map((r) => r.years), ["2024–2026", "2024–2025", "2022–2023", "2017–2021"]);
  assert.equal(coach.certifications.length, 4);
  assert.equal(coach.background.length, 3);
  const all = strings({ coach, credibility: hero.credibilityItems });
  assert.deepEqual(all.filter(([, s]) => /one-year|diploma|bir yıllık|kolej/i.test(s)), []);
  assert.match(coach.background[1].en, /completed the Fitness & Health Promotion program at Seneca in Toronto \(2024–2025\)/);
  assert.match(coach.background[1].tr, /Toronto'daki Seneca'da Fitness & Health Promotion programını tamamladı \(2024–2025\)/);
  // The unconfirmed numbers are gone.
  assert.deepEqual(all.filter(([, s]) => /5\+ years|years in practice|certifications$/i.test(s) && !/^Certifications$/.test(s)), []);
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

test("/privacy says who can see the data and never promises an email that is not sent", () => {
  const sections = MARKETING.privacy.sections;
  const who = sections.find((x) => x.heading.en === "Who sees it");
  assert.equal(
    who.body.en,
    "Alişan. The developer who maintains this site can access the database for technical support, and the services that host the site (Supabase, Vercel) store it for him. Nobody else.",
  );
  assert.match(who.body.tr, /Supabase, Vercel/);
  const deletion = sections.find((x) => "bodyNoContact" in x);
  assert.equal(deletion.bodyNoContact.en, "Tell Alişan during your call and your booking and your answers are deleted.");
  for (const lang of ["en", "tr"]) {
    assert.doesNotMatch(deletion.bodyNoContact[lang], /e-?mail|e-posta/i, `${lang}: no email without PRIVACY_CONTACT`);
    assert.match(deletion.body[lang], /\{contact\}/, `${lang}: the contact version stays`);
  }
});
