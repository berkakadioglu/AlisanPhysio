/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { MARKETING, pageTitle, priceLabel, sampleProgramHref, visibleFaqItems } = require("../src/lib/marketing-content.ts");
const { fmsCopy } = require("../src/lib/fms-copy.ts");
const { INDEXABLE_PATHS, SOCIAL_LINKS, PRIVACY_CONTACT, PUBLIC_SAMPLE_TOKEN } = require("../src/lib/brand.ts");
const { PUBLIC_PATHS } = require("../src/lib/constants.ts");
const { t } = require("../src/lib/i18n.ts");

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
  assert.equal(pageTitle(t("en", "title.signIn")), "Sign in | Train with Alisan");
  assert.equal(pageTitle(t("tr", "title.signIn")), "Giriş | Train with Alisan");
  assert.match(read("app/login/page.tsx"), /pageTitle\(t\(await getLang\(\), "title\.signIn"\)\)/);
});

test("Turkish on the public funnel speaks as 'sen' (home, booking, assessment form)", () => {
  const { hero, phone, month, plans, coach, faq, closing, nav, footer, privacy } = MARKETING;
  const tr = [
    ...strings({ hero, phone, month, plans, coach, faq, closing, nav, footer, privacy, assessment: MARKETING.assessment }),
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

test("the amount is written once, in the pricing config", () => {
  assert.equal(priceLabel(MARKETING.pricing.plans[0].price.en), "CAD 120");
  assert.equal(priceLabel(MARKETING.pricing.plans[0].price.tr), "CAD 120", "prices stay in CAD in Turkish");
  const { pricing, demo, ...rest } = MARKETING;
  void pricing; void demo;
  assert.deepEqual(strings(rest).filter(([, s]) => /CAD|\b120\b/.test(s)), []);
  // The two facts above the button.
  assert.deepEqual([MARKETING.hero.free, MARKETING.hero.freeNote, MARKETING.hero.priceNote], [
    { en: "Free", tr: "Ücretsiz" },
    { en: "your first call", tr: "ilk görüşmen" },
    { en: "a month, if you continue", tr: "aylık, devam edersen" },
  ]);
});

test("the headline: exactly these words, and no claim of a licence anywhere on the funnel", () => {
  assert.deepEqual(MARKETING.hero.headline, {
    en: ["Get stronger.", "Coached by a physiotherapist."],
    tr: ["Daha güçlü ol.", "Fizyoterapist koçluğunda."],
  });
  const { hero, phone, month, plans, coach, faq, closing } = MARKETING;
  assert.deepEqual(strings({ hero, phone, month, plans, coach, faq, closing }).filter(([, s]) => /register|licen[sc]|lisanslı|kayıtlı/i.test(s)), []);
});

test("the plan lists the five included items, exact EN/TR copy (no supplement-plan claim)", () => {
  assert.deepEqual(MARKETING.plans.included, [
    {
      title: { en: "Personalized program", tr: "Sana özel program" },
      line: { en: "Built for you, updated every month.", tr: "Sana göre hazırlanır, her ay yenilenir." },
    },
    {
      title: { en: "A video for every exercise", tr: "Her harekete video" },
      line: { en: "Watch it in the app while you train.", tr: "Antrenman sırasında uygulamada izle." },
    },
    {
      title: { en: "Nutrition guidance", tr: "Beslenme rehberi" },
      line: { en: "Meals with amounts, if you want it.", tr: "İstersen, miktarlarıyla öğünler." },
    },
    {
      title: { en: "Weekday messages", tr: "Hafta içi mesaj" },
      line: { en: "Replies within 24 hours.", tr: "24 saat içinde cevap." },
    },
    {
      title: { en: "Monthly review", tr: "Aylık değerlendirme" },
      line: { en: "What worked, what to change.", tr: "Ne işe yaradı, ne değişecek." },
    },
  ]);
  for (const [at, s] of strings(MARKETING.plans)) {
    assert.doesNotMatch(s, /supplement|takviye/i, at);
  }
  assert.deepEqual(MARKETING.plans.title, { en: "One plan. Your first call is free.", tr: "Tek plan. İlk görüşmen ücretsiz." });
  assert.deepEqual(MARKETING.plans.priceNote, { en: "per month, everything below included", tr: "aylık, aşağıdakilerin hepsi dahil" });
});

test("sampleProgramHref: /p/<token> while a token is set, nothing while it is empty", () => {
  assert.equal(sampleProgramHref(""), null);
  assert.equal(sampleProgramHref("   "), null);
  assert.equal(sampleProgramHref("k3J9-xQ_2"), "/p/k3J9-xQ_2");
  assert.equal(sampleProgramHref(" abc "), "/p/abc");
  assert.equal(sampleProgramHref("a/b?c"), "/p/a%2Fb%3Fc");
  // Today no sample is chosen, and the home page passes the token through the helper.
  assert.equal(PUBLIC_SAMPLE_TOKEN, "");
  assert.match(read("components/home/home-page.tsx"), /sampleProgramHref\(PUBLIC_SAMPLE_TOKEN\)/);
  assert.deepEqual(MARKETING.plans.sampleLink, { en: "See a sample program", tr: "Örnek bir programa bak" });
});

test("the public funnel uses Canadian spelling: program, personalized (home, /privacy, booking, assessment)", () => {
  // The demo is sample dashboard copy and keeps the dashboard's wording.
  const { hero, phone, month, plans, coach, faq, closing, nav, footer, privacy, pricing, assessment } = MARKETING;
  const en = [
    ...strings({ hero, phone, month, plans, coach, faq, closing, nav, footer, privacy, pricing, assessment }),
    ...strings({ en: fmsCopy("en").book }, "booking"),
  ].filter(([at]) => /(^|\.)en(\.|\[|$)/.test(at));
  assert.ok(en.length > 60, `English strings found: ${en.length}`);
  assert.deepEqual(en.filter(([, s]) => /programme|personalis/i.test(s)), []);
});

test("navigation: Your month · Your coach · Plan · Questions, no Demo link; /demo is not indexed", () => {
  assert.deepEqual(MARKETING.nav.links.map((l) => l.href), ["/#month", "/#coach", "/#plans", "/#faq"]);
  assert.deepEqual(MARKETING.nav.links.map((l) => l.label.en), ["Your month", "Your coach", "Plan", "Questions"]);
  assert.deepEqual(MARKETING.nav.links.map((l) => l.label.tr), ["Bir ayın", "Koçun", "Plan", "Sorular"]);
  assert.deepEqual([MARKETING.nav.portal.client, MARKETING.nav.portal.staff], [{ en: "My program", tr: "Programım" }, { en: "Admin", tr: "Yönetim" }]);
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
  // Covers: what is collected, why, where, workouts, pain reports, who sees it, how long, deletion.
  assert.equal(MARKETING.privacy.sections.length, 8);
  for (const heading of ["Your workouts", "Pain reports"]) {
    const { body } = MARKETING.privacy.sections.find((s) => s.heading.en === heading);
    assert.match(body.en, /only you and Alişan see/);
    assert.match(body.en, /remove/);
    assert.match(body.tr, /yalnızca sen ve Alişan görür/);
    assert.match(body.tr, /sil/i);
  }
});

test("Turkish public copy says 'görüşme', never 'Randevu al'", () => {
  const all = [...strings(MARKETING, "MARKETING"), ...strings(fmsCopy("tr").book, "fms.tr.book")];
  assert.deepEqual(all.filter(([at, s]) => !at.startsWith("MARKETING.demo") && /randevu al/i.test(s)), []);
  assert.deepEqual(MARKETING.nav.book.label, { en: "Book a call", tr: "Görüşme al" });
  assert.deepEqual(MARKETING.hero.primaryCta, { en: "Book a free 30-min call", tr: "Ücretsiz 30 dk görüşme al" });
  const { hero, phone, month, plans, coach, faq, closing, nav, footer } = MARKETING;
  assert.deepEqual(strings({ hero, phone, month, plans, coach, faq, closing, nav, footer }).filter(([, s]) => /randevu/i.test(s)), []);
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
  assert.equal(coach.timeline.length, 4);
  assert.deepEqual(coach.timeline.map((r) => r.years), ["2024–2026", "2024–2025", "2022–2023", "2017–2021"]);
  assert.equal(coach.certifications.length, 4);
  const all = strings({ coach, strip: hero.strip });
  assert.deepEqual(all.filter(([, s]) => /one-year|diploma|bir yıllık|kolej/i.test(s)), []);
  assert.deepEqual(coach.timeline[1].title, { en: "Fitness & Health Promotion, Seneca", tr: "Fitness & Health Promotion, Seneca" });
  // The unconfirmed numbers are gone.
  assert.deepEqual(all.filter(([, s]) => /5\+ years|years in practice|certifications$/i.test(s) && !/^Certifications$/.test(s)), []);
});

test("/pricing is a permanent redirect to /#plans and is no longer listed anywhere", async () => {
  const config = require("../next.config.ts").default;
  const redirects = await config.redirects();
  assert.deepEqual(redirects.filter((r) => r.permanent), [{ source: "/pricing", destination: "/#plans", permanent: true }]);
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
  // Home: the inline variant, with the line about what follows the call as its aside.
  assert.match(read("components/home/home-page.tsx"), /<FreeCallBooking\s+lang=\{lang\}\s+aside=\{/);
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
