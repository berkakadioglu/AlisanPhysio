/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Ad-block cosmetic filters (AdGuard's generic list ships
// `.marketing-container { display: none !important; }`) blank out any public
// page whose rendered DOM uses blocker-list names. This renders the real route
// trees of every public page and fails if a class, id or data attribute
// contains "marketing" or a blocker-list word.
// Production React: the markup visitors get, without dev-only key warnings
// from the resolver re-creating children arrays.
process.env.NODE_ENV = "production";
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const { renderToString } = require("react-dom/server");

const SRC = path.join(__dirname, "../src");
const h = React.createElement;

// ---------------------------------------------------------------------------
// Request-scoped Next.js modules, stubbed so the render needs no server,
// database or network. Stubs forward every DOM prop so names are preserved.

const request = { pathname: "/", lang: "en" };
const CLIENT = Symbol("use client");

function Link({ href, prefetch, replace, scroll, shallow, passHref, locale, legacyBehavior, onNavigate, ...rest }) {
  void prefetch; void replace; void scroll; void shallow; void passHref; void locale; void legacyBehavior; void onNavigate;
  return h("a", { href: typeof href === "string" ? href : href?.pathname ?? "", ...rest });
}
function Image({ src, alt, fill, priority, sizes, quality, placeholder, blurDataURL, loader, unoptimized, ...rest }) {
  void fill; void priority; void sizes; void quality; void placeholder; void blurDataURL; void loader; void unoptimized;
  return h("img", { src: typeof src === "string" ? src : src?.src, alt, ...rest });
}
function Script({ children, strategy, ...rest }) {
  void strategy;
  return h("script", { ...rest, dangerouslySetInnerHTML: { __html: String(children ?? "") } });
}
const noop = () => {};
const stubs = {
  "next/link": { __esModule: true, default: Link },
  "next/image": { __esModule: true, default: Image },
  "next/script": { __esModule: true, default: Script },
  "next/font/local": { __esModule: true, default: () => ({ variable: "font-var", className: "font-class" }) },
  "next/headers": {
    headers: async () => new Headers({ "accept-language": request.lang }),
    cookies: async () => {
      const jar = new Map([["lang", request.lang]]);
      return { get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined), getAll: () => [], has: (name) => jar.has(name) };
    },
  },
  "next/navigation": {
    usePathname: () => request.pathname,
    useSearchParams: () => new URLSearchParams(),
    useRouter: () => ({ push: noop, replace: noop, refresh: noop, back: noop, forward: noop, prefetch: noop }),
    redirect: (to) => { throw new Error(`redirect(${to}) during public render`); },
    notFound: () => { throw new Error("notFound() during public render"); },
  },
  "server-only": {},
  // Anonymous visitor: the auth-aware header renders its signed-out state.
  "@/lib/viewer": { getViewer: async () => null },
};
const load = Module._load;
Module._load = function (spec, parent, main) {
  if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec];
  return load.call(this, spec, parent, main);
};
require.extensions[".css"] = () => {};

// Tag exports of "use client" modules: React renders those; everything else
// in the tree is a server component the resolver below calls directly.
for (const ext of [".ts", ".tsx"]) {
  const compile = require.extensions[ext];
  require.extensions[ext] = (module, filename) => {
    compile(module, filename);
    if (!/^\s*["']use client["']/.test(fs.readFileSync(filename, "utf8"))) return;
    for (const value of Object.values(module.exports)) {
      if (typeof value === "function") value[CLIENT] = true;
    }
  };
}

const app = (file) => require(path.join(SRC, "app", file)).default;

// react-dom/server cannot render async server components, so resolve every
// server component (sync or async) to host/client elements first.
async function resolve(node) {
  if (Array.isArray(node)) return Promise.all(node.map(resolve));
  if (!React.isValidElement(node)) return node;
  const { type, props } = node;
  if (typeof type === "function" && !type[CLIENT] && !(type.prototype && type.prototype.isReactComponent)) {
    return resolve(await type(props));
  }
  const next = {};
  for (const [key, value] of Object.entries(props)) {
    next[key] = React.isValidElement(value) || Array.isArray(value) ? await resolve(value) : value;
  }
  return h(type, { ...next, key: node.key ?? undefined });
}

const ROUTES = {
  "/": () => [app("(marketing)/page.tsx"), {}],
  "/fms": () => [app("(marketing)/fms/layout.tsx"), app("(marketing)/fms/page.tsx"), {}],
  "/assessment": () => [app("(marketing)/assessment/layout.tsx"), app("(marketing)/assessment/page.tsx"), { searchParams: Promise.resolve({}) }],
  "/demo": () => [app("(marketing)/demo/layout.tsx"), app("(marketing)/demo/page.tsx"), {}],
  "/privacy": () => [app("(marketing)/privacy/layout.tsx"), app("(marketing)/privacy/page.tsx"), {}],
  "/assessment?prep=1": () => [app("(marketing)/assessment/layout.tsx"), app("(marketing)/assessment/page.tsx"), { searchParams: Promise.resolve({ prep: "1" }) }],
};

async function renderRoute(pathname, lang) {
  request.pathname = pathname;
  request.lang = lang;
  const parts = ROUTES[pathname]();
  const pageProps = parts.pop();
  const Page = parts.pop();
  let tree = h(Page, pageProps);
  for (const Layout of [...parts].reverse()) tree = h(Layout, null, tree);
  tree = h(app("layout.tsx"), null, h(app("(marketing)/layout.tsx"), null, tree));
  return renderToString(await resolve(tree));
}

// ---------------------------------------------------------------------------
// HTML scanning.

const decode = (value) =>
  value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Every element's attributes. Script and style bodies are skipped. */
function elements(html) {
  const markup = html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, "$1$3");
  const found = [];
  for (const [, tag, attrs] of markup.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attributes = {};
    for (const [, name, value] of attrs.matchAll(/([^\s=/>"']+)(?:="([^"]*)")?/g)) {
      attributes[name.toLowerCase()] = decode(value ?? "");
    }
    found.push({ tag: tag.toLowerCase(), attributes });
  }
  return found;
}

/** Every DOM-facing name: class tokens, ids, data-* names and their values. */
function domNames(html) {
  const names = [];
  for (const { tag, attributes } of elements(html)) {
    for (const [name, value] of Object.entries(attributes)) {
      if (name === "class") for (const token of value.split(/\s+/).filter(Boolean)) names.push({ kind: "class", name: token, tag });
      if (name === "id") names.push({ kind: "id", name: value, tag });
      if (name.startsWith("data-")) {
        names.push({ kind: "data attribute", name, tag });
        if (value) names.push({ kind: `${name} value`, name: value, tag });
      }
    }
  }
  return names;
}

const matchesClass = (html, className) =>
  elements(html).filter(({ attributes }) => (attributes.class ?? "").split(/\s+/).includes(className));

// Words generic cosmetic filters key on, matched as whole name segments so
// words that merely contain them ("loading", "header") are not flagged.
const BLOCKER_WORDS = ["ad", "ads", "adv", "advert", "advertisement", "banner", "promo", "promoted", "sponsor", "sponsored", "popup", "pop-up"];
const BLOCKER_SEGMENT = new RegExp(`(^|[-_:])(${BLOCKER_WORDS.join("|")})($|[-_:])`, "i");
const BLOCKER_ANYWHERE = /banner|promo|sponsor|popup|advert/i;

function violations(html) {
  return domNames(html).filter(({ name }) =>
    /marketing/i.test(name) || BLOCKER_SEGMENT.test(name) || BLOCKER_ANYWHERE.test(name));
}

const describe = (list) => list.map(({ kind, name, tag }) => `<${tag}> ${kind} "${name}"`).join("\n  ");

// ---------------------------------------------------------------------------

test("the scanner catches the names ad blockers hide", () => {
  const bad = '<div class="x marketing-container"><p id="ad-slot" data-marketing-reveal="">a</p><span class="promo-box"></span></div>';
  assert.equal(matchesClass(bad, "marketing-container").length, 1);
  assert.deepEqual(violations(bad).map((v) => v.name).sort(), ["ad-slot", "data-marketing-reveal", "marketing-container", "promo-box"]);
  assert.deepEqual(violations('<div class="twa-container loading header-shadow" id="main-content"></div>'), []);
});

for (const pathname of Object.keys(ROUTES)) {
  test(`${pathname} renders with no ad-blocker-bait class, id or data attribute`, async () => {
    for (const lang of ["en", "tr"]) {
      const html = await renderRoute(pathname, lang);
      assert.ok(html.length > 2000, `${pathname} (${lang}) rendered almost nothing`);
      assert.deepEqual(matchesClass(html, "marketing-container"), [], `${pathname} (${lang}) has a .marketing-container element`);
      const bad = violations(html);
      assert.equal(bad.length, 0, `${pathname} (${lang}) renders blocker-list names:\n  ${describe(bad)}`);
      // Guard against a vacuous pass: the real page tree rendered.
      assert.match(html, /<html lang="(en|tr)"/);
      assert.match(html, /<div class="twa">/, `${pathname} (${lang}) lost the public scope class`);
      assert.ok(matchesClass(html, "twa-container").length > 0, `${pathname} (${lang}) has no .twa-container`);
    }
  });
}

test("the inline init script uses the twa- names and keeps the visibility watchdog", async () => {
  const html = await renderRoute("/", "en");
  const init = html.match(/<script id="twa-init">([\s\S]*?)<\/script>/);
  assert.ok(init, "inline init script missing or renamed");
  assert.doesNotMatch(init[1], /marketing/i);
  for (const name of ["twa-motion-enabled", "twa-reveal-armed", "twaMotionReady"]) {
    assert.ok(init[1].includes(name), `init script no longer touches ${name}`);
  }
  // Content must stay visible when the motion script never runs (commit 8fe9af3):
  // without the runtime's ready flag, everything armed is released.
  assert.match(init[1], /setTimeout\(\(\) => \{\s*if \(root\.dataset\.twaMotionReady !== "true"\) releaseMotion\(\);/);
  // The loading veil is gone (it cost seconds on every first visit).
  assert.doesNotMatch(init[1], /veil/i);
  assert.doesNotMatch(html, /twa-loading-veil/);
});

test("server HTML never hides content: reveal styles apply only once the runtime arms a node", () => {
  const css = fs.readFileSync(path.join(SRC, "app/globals.css"), "utf8");
  const hiding = [];
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/opacity:\s*0(?![.\d])|visibility:\s*hidden/.test(body)) continue;
    for (const part of selector.split(",").map((p) => p.trim())) {
      if (/data-twa-reveal|twa-hero h1|twa-hero__intro/.test(part) && !part.includes("twa-reveal-armed")) hiding.push(part);
    }
  }
  assert.deepEqual(hiding, []);
});

/** The first element with this id, with everything up to its closing tag (same-tag depth counted). */
function sectionById(html, id) {
  const open = html.match(new RegExp(`<([a-z]+)[^>]*\\bid="${id}"[^>]*>`));
  if (!open) return null;
  const tag = open[1];
  const start = open.index;
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = start + open[0].length;
  let depth = 1;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return html.slice(start);
}

const { MARKETING } = require(path.join(SRC, "lib/marketing-content.ts"));
const BRAND = require(path.join(SRC, "lib/brand.ts"));

/** Render with some content temporarily filled in, then put everything back. */
async function withContent(fill, run) {
  const saved = [];
  const set = (object, key, value) => {
    saved.push([object, key, object[key]]);
    object[key] = value;
  };
  fill(set);
  try {
    return await run();
  } finally {
    for (const [object, key, value] of saved.reverse()) object[key] = value;
  }
}

test("the home page order: hero, coach, plan & free call, questions, closing; booking in place", async () => {
  for (const lang of ["en", "tr"]) {
    const html = await renderRoute("/", lang);
    const at = (id) => html.indexOf(`id="${id}"`);
    for (const id of ["hero", "coach", "plans", "book", "faq"]) {
      assert.ok(at(id) > 0, `${lang}: #${id} missing`);
    }
    assert.ok(at("hero") < at("coach") && at("coach") < at("plans") && at("plans") < at("faq"), `${lang}: section order`);
    assert.ok(html.indexOf("twa-closing") > at("faq"), `${lang}: closing band after the questions`);
    assert.doesNotMatch(html, /id="how"|twa-steps|twa-step\b/, `${lang}: "How it works" is back`);
    assert.doesNotMatch(html, /twa-plan-card--intro/, `${lang}: the Intro call card is back`);
    assert.doesNotMatch(html, /href="\/pricing/, `${lang}: a link still points at /pricing`);
    assert.doesNotMatch(html, /href="\/assessment/, `${lang}: a public CTA still points at /assessment`);
    assert.doesNotMatch(html, /href="\/demo/, `${lang}: the home page still links to /demo`);
    for (const gone of ["twa-ticker", "twa-benefit", "twa-next", "twa-loading-veil"]) {
      assert.doesNotMatch(html, new RegExp(gone), `${lang}: ${gone} is back`);
    }
    // The section rail: 01–04.
    const rail = html.match(/<nav class="twa-section-rail"[\s\S]*?<\/nav>/);
    assert.ok(rail, `${lang}: section rail missing`);
    assert.deepEqual([...rail[0].matchAll(/href="#([a-z]+)"/g)].map((m) => m[1]), ["hero", "coach", "plans", "faq"]);
    assert.deepEqual([...rail[0].matchAll(/>(\d\d)</g)].map((m) => m[1]), ["01", "02", "03", "04"]);
    // Header: your coach, plan, questions and the booking button.
    const header = html.match(/<header[\s\S]*?<\/header>/)[0];
    assert.deepEqual(
      [...header.match(/<nav class="twa-navbar__links"[\s\S]*?<\/nav>/)[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
      ["/#coach", "/#plans", "/#faq"],
    );
    assert.match(header, /href="\/#book"/);
    // "After you book" sits in the plan band; the FAQ has no 01–04 numbering.
    assert.match(sectionById(html, "plans"), /twa-plans__after/);
    assert.doesNotMatch(sectionById(html, "faq"), /<summary><span[^>]*>0\d<\/span>/);
  }
  const en = await renderRoute("/", "en");
  assert.match(en, /CAD 120 \/ month · one plan/);
  assert.doesNotMatch(en, /Plans from/);
  const tr = await renderRoute("/", "tr");
  assert.match(tr, /Aylık CAD 120 · tek plan/);
});

test("content that is still empty does not render: video, portrait, approach, pending questions, social links", async () => {
  for (const lang of ["en", "tr"]) {
    const html = await renderRoute("/", lang);
    assert.doesNotMatch(html, /twa-video-card/, `${lang}: an empty video card rendered`);
    assert.match(html, /twa-hero__layout--solo/, `${lang}: the hero is not single-column without a video`);
    assert.doesNotMatch(html, /Meet Alişan|Alişan&#x27;la tanış|Alişan'la tanış/, `${lang}: the poster caption rendered`);
    const coach = sectionById(html, "coach");
    assert.doesNotMatch(coach, /<img|<figure/, `${lang}: an empty portrait rendered`);
    assert.doesNotMatch(coach, /twa-coach__approach/, `${lang}: an empty approach rendered`);
    // The hero chip shows the initials on a disc, never a silhouette.
    assert.match(html, /<span class="twa-coach-chip__avatar"[^>]*>AA<\/span>/);
    assert.doesNotMatch(html, /alisan-portrait\.svg|silhouette/);
    // Pending questions stay hidden.
    const faq = sectionById(html, "faq");
    assert.equal((faq.match(/<details/g) ?? []).length, 4, `${lang}: FAQ count`);
    assert.doesNotMatch(faq, /How do I pay|Can I cancel|Nasıl ödeme|İptal edebilir/);
    // No social link without a URL (and never a dead <span> chip).
    const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
    assert.doesNotMatch(footer, /Instagram|YouTube|WhatsApp/, `${lang}: an empty social link rendered`);
    assert.match(footer, /href="\/privacy"/);
  }
});

test("content renders once it exists: video card, portrait, approach, answered questions, social links", async () => {
  await withContent((set) => {
    set(MARKETING.hero, "videoId", "dQw4w9WgXcQ");
    set(MARKETING.coach, "portrait", "/media/test-portrait.jpg");
    set(MARKETING.coach, "approach", { en: "I coach strength like a physio.", tr: "Kuvveti bir fizyoterapist gibi çalıştırırım." });
    set(MARKETING.faq.items[4], "pending", false);
    set(MARKETING.faq.items[4], "answer", { en: "By card.", tr: "Kartla." });
    set(BRAND.SOCIAL_LINKS, "instagram", "https://instagram.com/example");
  }, async () => {
    const html = await renderRoute("/", "en");
    assert.match(html, /class="twa-video-card"/);
    assert.doesNotMatch(html, /twa-hero__layout--solo/);
    const coach = sectionById(html, "coach");
    assert.match(coach, /<img[^>]+src="\/media\/test-portrait\.jpg"/);
    assert.match(coach, /twa-coach__grid--photo/);
    assert.match(coach, /class="twa-coach__approach"[^>]*>I coach strength like a physio\./);
    assert.match(html, /<span class="twa-coach-chip__avatar[^"]*"[^>]*><img/);
    assert.equal((sectionById(html, "faq").match(/<details/g) ?? []).length, 5);
    assert.match(html, /<a[^>]+href="https:\/\/instagram\.com\/example"[^>]*>Instagram<\/a>/);
    assert.doesNotMatch(html, />YouTube</);
  });
  // Everything is back afterwards.
  assert.equal(MARKETING.hero.videoId, "");
  assert.equal(BRAND.SOCIAL_LINKS.instagram, "");
});

test("/demo is noindex and out of the sitemap; /privacy is in it", async () => {
  const demo = require(path.join(SRC, "app/(marketing)/demo/page.tsx"));
  const meta = await demo.generateMetadata();
  assert.deepEqual(meta.robots, { index: false, follow: false });
  const urls = require(path.join(SRC, "app/sitemap.ts")).default().map((entry) => entry.url);
  assert.equal(urls.some((u) => u.endsWith("/demo")), false);
  assert.ok(urls.some((u) => u.endsWith("/privacy")));
  const privacy = require(path.join(SRC, "app/(marketing)/privacy/page.tsx"));
  request.lang = "en";
  assert.equal((await privacy.generateMetadata()).title, "Privacy | Train with Alisan");
  request.lang = "tr";
  assert.equal((await privacy.generateMetadata()).title, "Gizlilik | Train with Alisan");
  // The demo page itself still renders for anyone with the URL.
  assert.match(await renderRoute("/demo", "en"), /twa-container/);
});

test("/privacy covers what, why, where, who, how long and deletion, in both languages", async () => {
  for (const lang of ["en", "tr"]) {
    const html = await renderRoute("/privacy", lang);
    assert.equal((html.match(/<h2/g) ?? []).length, 8, `${lang}: eight sections, workouts and pain reports among them`);
    assert.match(html, /Supabase/);
    assert.doesNotMatch(html, /\{contact\}|TODO|placeholder/i);
  }
});

test("source never reintroduces marketing- DOM names (CSS, selectors, dataset keys)", () => {
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|css)$/.test(entry.name)) files.push(full);
    }
  })(SRC);
  const DOM_NAME = /(?<![\w/@])marketing[-_]|\.marketing(?![\w-])|dataset\.marketing|className="marketing"/;
  const hits = [];
  for (const file of files) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // prose comments
      if (DOM_NAME.test(line)) hits.push(`${path.relative(SRC, file)}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, []);
});

test("prep mode (/assessment?prep=1) renders a compact header, so the contact step is on screen", async () => {
  const { MARKETING } = require("../src/lib/marketing-content.ts");
  for (const lang of ["en", "tr"]) {
    const prep = await renderRoute("/assessment?prep=1", lang);
    assert.match(prep, /class="twa-assessment-hero twa-assessment-hero--prep"/);
    assert.match(prep, /class="twa-assessment-form-section twa-assessment-form-section--prep"/);
    assert.doesNotMatch(prep, /twa-assessment-hero__mark/, `${lang}: no decorative mark in prep mode`);
    const intro = MARKETING.assessment.intro[lang].replace(/'/g, "&#x27;");
    assert.ok(!prep.includes(intro), `${lang}: no intro paragraph in prep mode`);
    assert.match(prep, /<h1 id="assessment-heading"/, `${lang}: the page keeps its h1`);
    const plain = await renderRoute("/assessment", lang);
    assert.doesNotMatch(plain, /twa-assessment-hero--prep/);
    assert.match(plain, /twa-assessment-hero__mark/);
    assert.ok(plain.includes(intro), `${lang}: the intro stays without prep`);
  }
});
