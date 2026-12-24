/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
const readRoot = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const { youtubePlayerUrl } = require("../src/lib/youtube.ts");
const { PUBLIC_PATHS } = require("../src/lib/constants.ts");
const { NOINDEX_PATHS, PUBLIC_SAMPLE_TOKEN } = require("../src/lib/brand.ts");
const { isPublicPath } = require("../src/lib/route-access.ts");
const { t } = require("../src/lib/i18n.ts");

test("ONE program in three places: the link page, the client's home and view-as-client share the cards and the deck", () => {
  assert.ok(read("app/p/[token]/page.tsx").includes('from "@/components/programme-view/programme-view"'), "link page");
  for (const rel of ["components/programme-view/programme-view.tsx", "components/client-home/client-home.tsx"]) {
    const src = read(rel);
    assert.match(src, /<DayCards\b/, rel);
    assert.match(src, /<Deck\b/, rel);
    assert.match(src, /useProgramme\(\{/, rel);
  }
  assert.match(read("app/dashboard/page.tsx"), /<LiveHome\b/, "the home keeps what is open (live-home)");
  for (const rel of ["components/client-home/live-home.tsx", "app/dashboard/[programId]/page.tsx", "app/admin/clients/[id]/view/client-view-home.tsx"]) {
    assert.match(read(rel), /<ClientHome\b/, rel);
  }
});

test("no total exercise count anywhere in the view; days by number, never by id", () => {
  for (const rel of ["components/programme-view/programme-view.tsx", "components/client-home/client-home.tsx", "components/client-home/programs-sheet.tsx", "app/p/[token]/page.tsx"]) {
    const src = read(rel);
    assert.doesNotMatch(src, /exercisesCount|exercises\.length\}/, rel);
  }
  for (const rel of ["programme-view.tsx", "day-cards.tsx", "use-open-day.ts", "use-programme.ts"]) {
    assert.doesNotMatch(read(`components/programme-view/${rel}`), /day\.id|exercises\.length\}/, rel);
  }
  const hook = read("components/workout/use-day-workouts.ts");
  assert.match(hook, /takeUp\(workouts, daysNow, now, recordId\)/);
  assert.match(hook, /dayNumber: /);
  assert.doesNotMatch(hook, /day\.id|exercise\.id/);
  assert.match(read("components/programme-view/use-programme.ts"), /useDayWorkouts\(\{ days, scope: workoutScope, preview, known, account, onRecord, asOf, onBehind \}\)/, "the storage scope reaches the hook");
  assert.match(read("components/client-home/client-home.tsx"), /preview=\{readOnly\}/, "the staff preview never says that something was saved");
});

test("iPhone plays the video inline: playsinline=1 on every YouTube embed, click-to-load kept", () => {
  assert.equal(youtubePlayerUrl("abcdefghijk"), "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&playsinline=1&rel=0");
  const embed = read("components/youtube-embed.tsx");
  assert.match(embed, /src=\{youtubePlayerUrl\(id\)\}/);
  assert.match(embed, /useState\(autoplay\)/, "the facade stays until the tap");
  // The link page sends no Referer (no-referrer), and YouTube refuses to play
  // without one (Error 153): the player gets the ORIGIN only, never the token path.
  for (const rel of ["components/youtube-embed.tsx", "components/home-video-card.tsx", "components/deck/deck-player.tsx"]) {
    assert.match(read(rel), /referrerPolicy="strict-origin-when-cross-origin"/, rel);
  }
  assert.match(read("components/home-video-card.tsx"), /playsinline=1/);
  const iframes = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.tsx$/.test(e.name) && fs.readFileSync(full, "utf8").includes("<iframe")) iframes.push(path.relative(SRC, full));
    }
  })(SRC);
  assert.deepEqual(iframes.sort(), ["components/deck/deck-player.tsx", "components/home-video-card.tsx", "components/youtube-embed.tsx"].map((p) => p.replace(/\//g, path.sep)).sort());
});

test("/p/ is public, never indexed and never leaks its token in a Referer", () => {
  assert.ok(PUBLIC_PATHS.includes("/p"));
  assert.equal(isPublicPath("/p/abc", PUBLIC_PATHS), true);
  assert.equal(isPublicPath("/p/abc/pdf", PUBLIC_PATHS), true);
  assert.equal(isPublicPath("/admin", PUBLIC_PATHS), false);
  assert.ok(NOINDEX_PATHS.includes("/p/"), "robots.txt disallows /p/");
  const config = readRoot("next.config.ts");
  assert.match(config, /source: "\/p\/:path\*"/);
  assert.match(config, /X-Robots-Tag", value: "noindex, nofollow/);
  assert.match(config, /Referrer-Policy", value: "no-referrer"/);
  assert.match(config, /"\/p\/\*\*": \["\.\/src\/lib\/pdf\/fonts\/\*\*"\]/, "PDF fonts traced for the public PDFs");
  const page = read("app/p/[token]/page.tsx");
  assert.match(page, /robots: \{ index: false, follow: false/);
  assert.match(page, /referrer: "no-referrer"/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /dynamic = "force-dynamic"/);
  assert.match(read("app/p/[token]/not-found.tsx"), /view\.gone/);
});

test("the public read uses the anon key + the 0023 function, never the service role", () => {
  const server = read("lib/shared-program-server.ts");
  assert.match(server, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  assert.match(server, /rpc\("get_shared_program"/);
  for (const rel of ["lib/shared-program-server.ts", "app/p/[token]/page.tsx", "app/p/[token]/pdf/route.ts", "app/p/[token]/not-found.tsx"]) {
    const src = read(rel);
    assert.doesNotMatch(src, /SERVICE_ROLE|supabase\/admin|createAdminClient/, rel);
  }
  assert.doesNotMatch(read("app/admin/share-actions.ts"), /SERVICE_ROLE|createAdminClient/, "share switches use the staff session");
  assert.match(read("app/admin/share-actions.ts"), /requireStaff\(\)/);
});

test("migration 0023: columns, unique token, insert reset, a definer function with a fixed search_path, no RLS change", () => {
  const sql = readRoot("supabase/migrations/0023_program_share_links.sql");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.match(code, /add column if not exists share_token text;/);
  assert.match(code, /add column if not exists share_enabled boolean not null default false;/);
  assert.match(code, /add column if not exists share_updated_at timestamptz;/);
  assert.match(code, /unique \(share_token\)/);
  assert.match(code, /before insert on public\.programs/);
  assert.match(code, /new\.share_token := null;[\s\S]*new\.share_enabled := false;/);
  assert.match(code, /function public\.get_shared_program\(p_token text\)[\s\S]*security definer set search_path = ''/);
  assert.match(code, /grant execute on function public\.get_shared_program\(text\) to anon, authenticated;/);
  assert.match(code, /where share_token = p_token and share_enabled = true/);
  assert.doesNotMatch(code, /create policy|drop policy|alter policy|disable row level security|grant select on/i);
  // Only the agreed fields leave the function.
  const keys = [...code.matchAll(/'([a-z_]+)', /g)].map((m) => m[1]);
  assert.deepEqual([...new Set(keys)].sort(), [
    "days", "exercises", "first_name", "instructions", "kind", "library_video_url", "media_url", "month_start_date", "name", "notes", "reps", "sets", "title", "ungrouped",
  ].sort());
  assert.match(sql, /-- Verification/);
});

test("given copy: the 'no longer shared' page, EN and TR", () => {
  assert.equal(t("en", "view.gone"), "This link is no longer shared. Ask Alişan for a new one.");
  assert.equal(t("tr", "view.gone"), "Bu link artık paylaşılmıyor. Alişan'dan yenisini iste.");
});

test("client-facing view + message copy: no em dashes, Turkish says 'sen', Canadian 'program'", () => {
  const i18n = read("lib/i18n.ts");
  const keys = [...new Set([...i18n.matchAll(/"((?:view|share\.msg|share\.pageTitle|pdf|deck|daily)\.?[\w.]*)":/g)].map((m) => m[1]))];
  assert.ok(keys.length >= 25, `keys: ${keys.length}`);
  for (const key of keys) {
    for (const lang of ["en", "tr"]) {
      const text = t(lang, key);
      assert.notEqual(text, key, `${lang} ${key} exists`);
      assert.equal(text.includes("—"), false, `${lang} ${key} has an em dash`);
    }
    assert.doesNotMatch(t("en", key), /programme|personalis/i, key);
    assert.doesNotMatch(t("tr", key).replace(/henüz/giu, ""), /\b(siz|sizin|size)\b|\p{L}(n[ıiuü]z)\b/iu, key);
  }
});

test("everything the CLIENT reads in English says 'program' (dashboard, review, link page, PDFs, messages); admin copy is untouched", () => {
  const i18n = read("lib/i18n.ts");
  const enBlock = i18n.slice(i18n.indexOf("const en"), i18n.indexOf("const tr: Dict"));
  const keys = [...new Set([...enBlock.matchAll(/^\s*"([\w.-]+)":/gm)].map((m) => m[1]))];
  const CLIENT = /^(home|account|week|days|deck|dash|prog|view|pdf|effort|review\.(notDue|none|clientHeading)|err\.review|share\.msg|share\.pageTitle|ed\.fallback\.programme$)/;
  const clientKeys = keys.filter((k) => CLIENT.test(k));
  assert.ok(clientKeys.length > 60, `client-facing keys: ${clientKeys.length}`);
  assert.deepEqual(clientKeys.filter((k) => /programme/i.test(t("en", k))), []);
  assert.equal(t("en", "dash.tab.programme"), "Program");
  assert.equal(t("en", "review.clientHeading"), "Monthly program review");
  assert.match(read("app/dashboard/review/page.tsx"), /t\(lang, "review\.clientHeading"\)/);
  // Admin wording stays British.
  assert.equal(t("en", "review.heading"), "Monthly programme review");
  assert.equal(t("en", "share.title"), "Share programme");
});

test("the sample link stays off until a token is set", () => {
  assert.equal(PUBLIC_SAMPLE_TOKEN, "");
});
