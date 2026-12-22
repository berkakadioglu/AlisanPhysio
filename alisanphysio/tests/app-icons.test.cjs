/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const at = (...p) => path.join(__dirname, "..", ...p);
const { config } = require("../src/proxy.ts");
const manifest = require("../src/app/manifest.ts").default;
const { pageTitle } = require("../src/lib/brand.ts");

test("the manifest names the app, stays a web page and lists files that exist", () => {
  const m = manifest();
  assert.equal(m.name, "Train with Alisan");
  assert.equal(m.short_name, "Alisan");
  assert.equal(m.start_url, "/dashboard");
  assert.equal(m.display, "browser");
  for (const icon of m.icons) assert.ok(fs.existsSync(at("public", icon.src)), icon.src);
  // The colours are the dark theme's background.
  const css = fs.readFileSync(at("src/app/globals.css"), "utf8");
  const dark = /\.dark \{[\s\S]*?--background: (#[0-9a-f]{6})/.exec(css)[1];
  assert.equal(m.background_color, dark);
  assert.equal(m.theme_color, dark);
});

test("a signed-out browser gets the manifest and the icons, not the sign-in page", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  for (const p of ["/manifest.webmanifest", "/favicon.ico", "/icon.svg", "/apple-icon.png", "/icon-192.png", "/robots.txt", "/sitemap.xml"])
    assert.equal(matcher.test(p), false, p);
  for (const p of ["/dashboard", "/admin", "/login", "/dashboard/manifest", "/manifest.webmanifest/x"]) assert.equal(matcher.test(p), true, p);
});

test("the tab icons are the brand's, not the create-next-app default", () => {
  for (const f of ["src/app/favicon.ico", "src/app/icon.svg", "src/app/apple-icon.png"]) assert.ok(fs.existsSync(at(f)), f);
  assert.match(fs.readFileSync(at("src/app/icon.svg"), "utf8"), /#C2BB93/i);
});

test("tab titles are '<Page> | Train with Alisan' everywhere; Overview is gone", () => {
  assert.equal(pageTitle("Program"), "Program | Train with Alisan");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]));
  for (const p of walk(at("src/app")).filter((p) => p.endsWith("page.tsx"))) {
    const s = fs.readFileSync(p, "utf8");
    assert.doesNotMatch(s, /· \$\{BRAND_NAME\}/, p);
    assert.doesNotMatch(s, /pageTitle\(t\(lang, "dash\.tab\.overview"/, p);
  }
});

test("buttons that write a WhatsApp message carry the WhatsApp glyph", () => {
  assert.match(fs.readFileSync(at("src/app/admin/share-dialog.tsx"), "utf8"), /<WhatsAppIcon/);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]));
  for (const p of walk(at("src")).filter((p) => /\.tsx$/.test(p))) {
    const s = fs.readFileSync(p, "utf8");
    if (/hatsAppUrl|whatsappUrl/.test(s)) assert.doesNotMatch(s, /MessageCircle/, p);
  }
  assert.match(fs.readFileSync(at("src/components/whatsapp-icon.tsx"), "utf8"), /fill="currentColor"/);
});
