/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// The client's home: whose rows it reads, what the page says in each state,
// what the staff preview leaves out, and where the removed pages lead.
require("./load-ts.cjs");
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) };
};
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const SRC = path.join(__dirname, "../src");
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8").replace(/\r\n/g, "\n");
const { I18nProvider } = require("../src/app/i18n-provider.tsx");
const { ToastProvider } = require("../src/app/toast.tsx");

const CLIENT = "4f1c2b3a-1111-4222-8333-444455556666";
const DEC = "9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff";
const NOV = "9a8b7c6d-bbbb-4bbb-8ccc-ddddeeeeffff";
const NOW = new Date("2026-12-12T09:00:00Z");
const V = "dQw4w9WgXcQ";

// ---------------------------------------------------------------------------
// The loader, on a recorded database

const program = (id, month, extra = {}) => ({
  id,
  title: month,
  month_start_date: month,
  notes: null,
  created_at: `${month}T06:12:00Z`,
  program_days: [{ id: `${id}-1`, title: "Upper body", order_index: 0 }],
  exercises: [{ id: `${id}-e`, name: "Press", sets: 3, reps: "10", media_url: `https://youtu.be/${V}`, order_index: 0, day_id: `${id}-1`, exercise_library: null }],
  ...extra,
});

/** Answers like PostgREST: rows by table, every call written down. */
function recorder(tables) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, filters: {}, methods: [] };
      calls.push(call);
      const answer = () => {
        const value = tables[table];
        const rows = typeof value === "function" ? value(call.filters) : (value ?? []);
        return { data: rows, error: null };
      };
      const query = new Proxy(
        {},
        {
          get(_, name) {
            if (name === "then") return (resolve) => resolve(answer());
            if (name === "maybeSingle") return async () => ({ data: answer().data[0] ?? null, error: null });
            return (...args) => {
              call.methods.push(name);
              if (name === "eq") call.filters[args[0]] = args[1];
              return query;
            };
          },
        },
      );
      return query;
    },
  };
}

const TABLES = {
  profiles: [{ full_name: "Deniz Çelik", role: "client", created_at: "2026-12-05T00:00:00Z", timezone: "Europe/Istanbul" }],
  programs: [program(DEC, "2026-12-01", { notes: "Train twice a week." }), program(NOV, "2026-11-01")],
  exercises: ({ program_id }) => program(program_id, "2026-12-01").exercises,
  program_reviews: [],
  notifications: [{ id: "n1", title: "Holiday hours", body: "Back on Monday.", read: false, created_at: "2026-12-10T08:00:00Z" }],
};
const loadWith = async (tables, input = {}) => {
  const { loadProgramPage } = require("../src/lib/program-home-data.ts");
  const db = recorder(tables);
  const page = await loadProgramPage(db, { clientId: CLIENT, programId: null, lang: "en", base: "/dashboard", readOnly: false, fallbackName: "deniz", now: NOW, ...input });
  return { page, calls: db.calls };
};

test("the loader only reads, and only this client's rows", async () => {
  const { page, calls } = await loadWith(TABLES);
  const scope = { profiles: "id", programs: "client_id", program_reviews: "client_id", notifications: "user_id" };
  assert.deepEqual([...new Set(calls.map((c) => c.table))].sort(), ["exercises", ...Object.keys(scope)].sort());
  for (const call of calls) {
    for (const write of ["insert", "update", "upsert", "delete", "rpc"]) assert.equal(call.methods.includes(write), false, `${call.table} ${write}`);
    if (call.table === "exercises") assert.equal(call.filters.program_id, DEC, "the open program's texts only");
    else assert.equal(call.filters[scope[call.table]], CLIENT, call.table);
  }
  assert.equal(calls.find((c) => c.table === "programs").filters.kind, "client");
  assert.equal(calls.find((c) => c.table === "notifications").filters.type, "manual");
  assert.equal(page.program.id, DEC);
  assert.equal(page.isHome, true);
  assert.deepEqual(page.earlier.map((p) => p.id), [NOV]);
  assert.equal(page.earlier[0].picture, V);
  assert.equal(page.client.initials, "DÇ");
  assert.equal(page.client.since, "November 2026", "the first program is older than the account");
});

test("a month that is not this client's is not found; an earlier one leads back", async () => {
  assert.equal((await loadWith(TABLES, { programId: "9a8b7c6d-cccc-4bbb-8ccc-ddddeeeeffff" })).page, null);
  const { page } = await loadWith(TABLES, { programId: NOV });
  assert.equal(page.isHome, false);
  assert.equal(page.homeMonth, "2026-12-01");
  assert.deepEqual(page.earlier, []);
});

test("the staff preview never asks for the client's messages", async () => {
  const { page, calls } = await loadWith(TABLES, { readOnly: true, base: `/admin/clients/${CLIENT}/view` });
  assert.equal(calls.some((c) => c.table === "notifications"), false);
  assert.equal(page.items.some((i) => i.kind === "message"), false);
  assert.doesNotMatch(JSON.stringify(page.items), /"\/dashboard/);
});

test("a failed read is an error, never an empty chat that says there is no program", async () => {
  const { loadProgramPage } = require("../src/lib/program-home-data.ts");
  const db = recorder(TABLES);
  const from = db.from.bind(db);
  db.from = (table) => {
    if (table !== "programs") return from(table);
    const q = new Proxy({}, { get: (_, name) => (name === "then" ? (r) => r({ data: null, error: { code: "57014" } }) : () => q) });
    return q;
  };
  await assert.rejects(loadProgramPage(db, { clientId: CLIENT, programId: null, lang: "en", base: "/dashboard", readOnly: false, fallbackName: "x", now: NOW }), /Could not load programs/);
});

// ---------------------------------------------------------------------------
// The page

function homeComponent() {
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/app/dashboard/actions") return { markMessageRead: async () => {}, signOut: async () => {}, setOwnLanguage: async () => {}, changeOwnPassword: async () => ({ ok: true }) };
    if (request === "next/navigation") return { useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams() };
    return original.call(this, request, parent, main);
  };
  try {
    return require("../src/components/client-home/client-home.tsx").default;
  } finally {
    Module._load = original;
  }
}
const ClientHome = homeComponent();
const html = (page, props = {}) => {
  const lang = props.lang ?? "en";
  return renderToStaticMarkup(
    React.createElement(I18nProvider, { lang }, React.createElement(ToastProvider, null, React.createElement(ClientHome, { lang, base: "/dashboard", page, ...props }))),
  );
};

test("the home: Alişan, the month, his note and message, the question, the day, the months before", async () => {
  const { page } = await loadWith(TABLES);
  const out = html(page);
  assert.match(out, /<h1[^>]*>December 2026<\/h1>/);
  for (const text of ["Alişan", "1 December", "Train twice a week.", "Holiday hours", "Which day today?", "Upper body", "Earlier programs"]) assert.ok(out.includes(text), text);
  assert.match(out, /<a [^>]*href="\/dashboard\/progress"[^>]*data-twa-week-strip|data-twa-week-strip[^>]*href="\/dashboard\/progress"/);
  assert.match(out, /<button[^>]*data-twa-me/);
  assert.doesNotMatch(out, /wa\.me/, "no number is set: no button");
  assert.doesNotMatch(out, /Not done yet/, "nothing is claimed before the phone was read");
});

test("the staff preview: no menu, no week, no links into the client's own pages", async () => {
  const base = `/admin/clients/${CLIENT}/view`;
  const { page } = await loadWith(TABLES, { readOnly: true, base });
  const out = html(page, { readOnly: true, base });
  assert.ok(out.includes("Upper body"));
  assert.doesNotMatch(out, /data-twa-me|data-twa-week-strip|href="\/dashboard/);
});

test("another month, and no program at all", async () => {
  const november = html((await loadWith(TABLES, { programId: NOV })).page);
  assert.ok(november.includes("This is your November program."));
  assert.match(november, /href="\/dashboard"[^>]*data-twa-back|data-twa-back[^>]*href="\/dashboard"/);
  assert.ok(november.includes("Back to December"));

  const empty = { ...TABLES, programs: [], notifications: [] };
  const none = html((await loadWith(empty)).page);
  assert.ok(none.includes("Hi Deniz."));
  assert.doesNotMatch(none, /data-twa-day=|data-twa-earlier-open|data-twa-week-strip/);

  const staff = html((await loadWith({ ...empty, profiles: [{ ...TABLES.profiles[0], role: "admin" }] })).page, { lang: "tr" });
  assert.match(staff, new RegExp(`href="/admin/clients/${CLIENT}/programs/new"`));
});

// ---------------------------------------------------------------------------
// What went

test("removed pages lead somewhere useful, for now only (307), and nothing stands in their way", async () => {
  const redirects = await require("../next.config.ts").default.redirects();
  const to = Object.fromEntries(redirects.map((r) => [r.source, r.destination]));
  for (const page of ["programme", "past", "upcoming", "availability", "profile"]) {
    assert.equal(to[`/dashboard/${page}`], "/dashboard");
    assert.equal(fs.existsSync(path.join(SRC, "app/dashboard", page)), false, page);
  }
  assert.equal(to["/admin/availability"], "/admin");
  assert.equal(to["/admin/clients/:id/view/programme"], "/admin/clients/:id/view");
  assert.equal(to["/admin/clients/:id/view/profile"], "/admin/clients/:id");
  for (const r of redirects.filter((x) => x.source !== "/pricing")) assert.equal(r.permanent, false, r.source);
});

test("scheduling is gone from both sides; the free call keeps its settings and its time zone", () => {
  for (const rel of ["app/admin/admin-header.tsx", "app/dashboard/layout.tsx", "components/client-home/client-home.tsx"]) {
    assert.doesNotMatch(read(rel), /appointment|availability|schedul/i, rel);
  }
  assert.match(read("app/admin/fms/actions.ts"), /timezone: input\.timezone/);
  assert.match(read("app/admin/fms/actions.ts"), /validFmsSettings\(input\)/);
});

test("staff get to their own program and back", () => {
  const header = read("app/admin/admin-header.tsx");
  assert.equal([...header.matchAll(/href[=:]\s*"\/dashboard"/g)].length, 2, "desktop and phone menu");
  assert.match(read("components/client-home/account-menu.tsx"), /client\.staff && \(\s*<Link href="\/admin"/);
});
