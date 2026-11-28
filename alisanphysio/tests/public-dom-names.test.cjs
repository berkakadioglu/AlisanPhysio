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

test("the home page is the funnel: sections, booking in place, no pricing page or assessment CTA", async () => {
  for (const lang of ["en", "tr"]) {
    const html = await renderRoute("/", lang);
    for (const id of ["hero", "plans", "book", "how", "coach", "faq"]) {
      assert.match(html, new RegExp(`id="${id}"`), `${lang}: #${id} missing`);
    }
    assert.doesNotMatch(html, /href="\/pricing/, `${lang}: a link still points at /pricing`);
    assert.doesNotMatch(html, /href="\/assessment/, `${lang}: a public CTA still points at /assessment`);
    for (const gone of ["twa-ticker", "twa-benefit", "twa-next", "twa-loading-veil"]) {
      assert.doesNotMatch(html, new RegExp(gone), `${lang}: ${gone} is back`);
    }
    // The section rail has the five home sections.
    const rail = html.match(/<nav class="twa-section-rail"[\s\S]*?<\/nav>/);
    assert.ok(rail, `${lang}: section rail missing`);
    assert.deepEqual([...rail[0].matchAll(/href="#([a-z]+)"/g)].map((m) => m[1]), ["hero", "plans", "how", "coach", "faq"]);
    // Header: plans, how it works, demo, and the booking button.
    assert.match(html, /href="\/#plans"/);
    assert.match(html, /href="\/#how"/);
    assert.match(html, /href="\/#book"/);
  }
  const en = await renderRoute("/", "en");
  assert.match(en, /Plans from CAD 120/);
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
