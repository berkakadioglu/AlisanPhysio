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
  const scope = { profiles: "id", programs: "client_id", program_reviews: "client_id", notifications: "user_id", workouts: "client_id", pain_reports: "client_id", running_workouts: "client_id" };
  assert.deepEqual([...new Set(calls.map((c) => c.table))].sort(), ["exercises", "program_adjustments", ...Object.keys(scope)].sort());
  for (const call of calls) {
    for (const write of ["insert", "update", "upsert", "delete", "rpc"]) assert.equal(call.methods.includes(write), false, `${call.table} ${write}`);
    if (call.table === "exercises" || call.table === "program_adjustments") assert.equal(call.filters.program_id, DEC, "the open program's texts only");
    else assert.equal(call.filters[scope[call.table]], CLIENT, call.table);
  }
  assert.equal(calls.find((c) => c.table === "programs").filters.kind, "client");
  assert.equal(calls.find((c) => c.table === "notifications").filters.type, "manual");
  assert.equal(page.program.id, DEC);
  assert.equal(page.isHome, true);
  assert.deepEqual(page.programs.map((p) => [p.id, p.now]), [[DEC, true], [NOV, false]], "every program, newest first");
  assert.deepEqual([page.programs[1].picture, page.programs[1].workouts, page.programs[1].days], [V, 0, [{ title: "Upper body" }]]);
  assert.equal(page.client.initials, "DÇ");
  assert.equal(page.client.since, "November 2026", "the first program is older than the account");
});

test("a month that is not this client's is not found; an earlier one leads back", async () => {
  assert.equal((await loadWith(TABLES, { programId: "9a8b7c6d-cccc-4bbb-8ccc-ddddeeeeffff" })).page, null);
  const { page } = await loadWith(TABLES, { programId: NOV });
  assert.equal(page.isHome, false);
  assert.equal(page.homeMonth, "2026-12-01");
  assert.deepEqual(page.programs.map((p) => [p.id, p.now]), [[DEC, true], [NOV, false]], "from every month to every other");
});

test("two programs in December: the newer one is the home, the older one says until when, one review for both", async () => {
  const DEC2 = "9a8b7c6d-dddd-4bbb-8ccc-ddddeeeeffff";
  const second = program(DEC2, "2026-12-01", { created_at: "2026-12-23T21:30:00Z", notes: "A lighter one." });
  const tables = (over = {}) => ({ ...TABLES, programs: [TABLES.programs[0], second, TABLES.programs[1]], ...over });
  const now = new Date("2026-12-27T09:00:00Z");
  const { page } = await loadWith(tables(), { now });
  assert.equal(page.program.id, DEC2);
  assert.equal(page.program.until, null);
  assert.deepEqual(page.programs.map((p) => [p.id, p.until]), [[DEC2, null], [DEC, "2026-12-24"], [NOV, null]], "the day in Istanbul");
  assert.equal(page.items.find((i) => i.key === "review").action.href, `/dashboard/review?program=${DEC2}`);
  assert.deepEqual(page.items.map((i) => i.key), ["day-0", "message-n1", "day-2", "note", "day-4", "review"], "the note stands on the day it was written");

  const old = await loadWith(tables(), { now, programId: DEC });
  assert.equal(old.page.isHome, false);
  assert.equal(old.page.homeMonth, "2026-12-01");
  assert.equal(old.page.items.some((i) => i.key === "review"), false, "asked for the newest only");
  const out = html(old.page);
  assert.match(out, /<h1[^>]*>December, until 24 Dec<\/h1>/);
  assert.ok(out.includes("This was your December program until 24 Dec."));
  assert.ok(html(old.page, { lang: "tr" }).includes("Bu, 24 Aralık&#x27;a kadar Aralık programındı."));

  // The older one was reviewed already: thanks for it, and nothing is asked again.
  const reviewed = await loadWith(tables({ program_reviews: [{ program_id: DEC }] }), { now });
  const line = reviewed.page.items.find((i) => i.key === "review");
  assert.equal(line.text, "Thanks for your December review.");
  assert.equal(line.action.href, `/dashboard/review?program=${DEC}`);
  // Deleted: the older one is December again.
  assert.equal((await loadWith(TABLES, { now })).page.program.until, null);
});

test("the unfinished workouts on the account come along, of every program; without the table (before 0027) none, and no error", async () => {
  const row = { id: "w1", program_id: NOV, day_number: 2, state: { v: 3, ticks: [1] }, changed_at: "2026-12-10T08:00:00.123+00:00" };
  const { page } = await loadWith({ ...TABLES, running_workouts: [row] });
  assert.deepEqual(page.running, { ready: true, copies: [{ id: "w1", program: NOV, dayNumber: 2, raw: JSON.stringify(row.state), changedAt: Date.parse("2026-12-10T08:00:00.123Z") }] });

  const { loadRunning } = require("../src/lib/records-data.ts");
  const answers = (error) => ({ from: () => new Proxy({}, { get: (_, name) => (name === "then" ? (resolve) => resolve({ data: null, error }) : undefined) ?? (() => answers(error).from()) }) });
  const error = console.error;
  const written = [];
  console.error = (...args) => written.push(args);
  try {
    assert.deepEqual(await loadRunning(answers({ code: "PGRST205" }), CLIENT), { ready: false, copies: [] });
    assert.deepEqual(written, []);
    assert.deepEqual(await loadRunning(answers({ code: "57014" }), CLIENT), { ready: true, copies: [] }, "only not read this time");
    assert.equal(written.length, 1);
  } finally {
    console.error = error;
  }
});

test("the staff preview never asks for the client's messages, nor for their unfinished workouts", async () => {
  const { page, calls } = await loadWith(TABLES, { readOnly: true, base: `/admin/clients/${CLIENT}/view` });
  assert.equal(calls.some((c) => c.table === "notifications" || c.table === "running_workouts"), false);
  assert.deepEqual(page.running, { ready: false, copies: [] });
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
  for (const text of ["Alişan", "1 December", "Train twice a week.", "Holiday hours", "Which day today?", "Upper body", "Programs"]) assert.ok(out.includes(text), text);
  assert.match(out, /<a [^>]*href="\/dashboard\/progress"[^>]*data-twa-week-strip|data-twa-week-strip[^>]*href="\/dashboard\/progress"/);
  assert.doesNotMatch(out, /DÇ/, "the initials are in the menu's tab now, on every page (client-shell)");
  assert.match(out, /<a href="https:\/\/wa\.me\/\d{8,15}"/, "the button to Alişan's chat");
  assert.doesNotMatch(out, /Not done yet/, "nothing is claimed before the phone was read");
});

test("an open page is asked for again when the client comes back, at most once a minute, and what is open stays", () => {
  const read = (rel) => require("node:fs").readFileSync(require("node:path").join(__dirname, "../src", rel), "utf8").replace(/\r\n/g, "\n");
  const { isOld, FRESH_FOR_MS } = require("../src/components/client-home/use-fresh.ts");
  assert.equal(FRESH_FOR_MS, 60_000);
  assert.deepEqual([isOld(1000, 60_999), isOld(1000, 61_000), isOld(9000, 1000)], [false, true, true], "also when the clock was put back");
  const fresh = read("components/client-home/use-fresh.ts");
  assert.ok(fresh.indexOf("await fetch(") < fresh.indexOf("router.refresh()"), "a small question goes first: without a server the refresh would take the page away");
  assert.match(fresh, /visibilitychange[\s\S]*pageshow/);
  assert.match(read("components/client-home/client-shell.tsx"), /useFresh\(!preview\)/);
  const live = read("components/client-home/live-home.tsx");
  assert.match(live, /if \(shown !== page && \(same \|\| !busy\)\) setShown\(page\);/, "another program waits until the open workout, or sheet, is closed");
  assert.match(read("components/client-home/client-home.tsx"), /const busy = isOpen \|\| routine \|\| programs;/);
});

test("the staff preview: no menu, no links into the client's own pages, the week only from the server's records", async () => {
  const base = `/admin/clients/${CLIENT}/view`;
  const { page } = await loadWith(TABLES, { readOnly: true, base });
  const out = html(page, { readOnly: true, base });
  assert.ok(out.includes("Upper body"));
  assert.doesNotMatch(out, /DÇ|href="\/dashboard/);
  assert.match(out, new RegExp(`href="${base}/progress"`));
  const before = html({ ...page, records: { ...page.records, ready: false } }, { readOnly: true, base });
  assert.doesNotMatch(before, /data-twa-week-strip/, "nothing is known: nothing is claimed");
});

// ---------------------------------------------------------------------------
// Workouts, pain reports, and what Alişan skipped or changed

const LIB = "22222222-2222-4222-8222-222222222222";
const RECORDS = {
  ...TABLES,
  exercises: [
    { ...program(DEC, "2026-12-01").exercises[0], library_id: LIB },
    { ...program(DEC, "2026-12-01").exercises[0], id: "e2", name: "Row", order_index: 1 },
  ],
  workouts: [{ id: "77777777-7777-4777-8777-777777777777", program_id: DEC, day_number: 1, day_title: "Upper", started_at: "2026-12-10T16:00:00Z", finished_at: "2026-12-10T16:42:00Z", seconds: 2520, exercises_done: 2, exercises_total: 2 }],
  pain_reports: [
    { id: "88888888-8888-4888-8888-888888888888", client_id: CLIENT, program_id: DEC, day_number: 1, day_title: "Upper", exercise_key: LIB, exercise_name: "Press", level: "lot", choice: "skip", words: "Right shoulder", reported_at: "2026-12-10T16:20:00Z", local_date: "2026-12-10", fine_at: null, seen_at: "2026-12-10T18:00:00Z", answer: "Half the weight this week.", answered_at: "2026-12-10T18:05:00Z" },
  ],
  program_adjustments: [
    { id: "a1", exercise_key: "row", exercise_name: "Row", kind: "skip", replacement: null, message: null, created_at: "2026-12-10T18:10:00Z" },
    { id: "a2", exercise_key: LIB, exercise_name: "Press", kind: "change", replacement: { library_id: null, name: "Floor Press", video_url: null, instructions: null, sets: 4, reps: "10" }, message: "Try this one instead.", created_at: "2026-12-10T18:11:00Z" },
  ],
};

test("the chat: what hurt, his answer, and what he skipped or changed, in the order it was said", async () => {
  const { page } = await loadWith(RECORDS);
  const said = page.items.filter((i) => i.kind === "pain" || i.kind === "about");
  assert.deepEqual(said.map((i) => i.key), ["pain-88888888-8888-4888-8888-888888888888", "answer-88888888-8888-4888-8888-888888888888", "adjust-a1", "adjust-a2"]);
  assert.equal(said[2].text, "Hi Deniz, please skip Row this month.");
  assert.equal(said[3].text, "Try this one instead.");
  assert.deepEqual(page.program.days[0].exercises.map((e) => [e.name, e.was ?? null, Boolean(e.off)]), [["Floor Press", "Press", false], ["Row", null, true]]);
  const out = html(page);
  for (const text of ["Press hurts, a lot", "Right shoulder", "19:20, seen by Alişan", "Half the weight this week.", "Hi Deniz, please skip Row this month."]) assert.ok(out.includes(text), text);

  const turkish = (await loadWith(RECORDS, { lang: "tr" })).page;
  assert.equal(turkish.items.find((i) => i.key === "adjust-a1").text, "Merhaba Deniz, bu ay Row hareketini atla.");
  const preview = await loadWith(RECORDS, { readOnly: true, base: `/admin/clients/${CLIENT}/view` });
  assert.equal(preview.page.items.filter((i) => i.kind === "pain" || i.kind === "about").length, 4, "the preview shows them too");
});

test("an earlier month shows its own reports, never this month's", async () => {
  const { page } = await loadWith(RECORDS, { programId: NOV });
  assert.equal(page.items.some((i) => i.kind === "pain"), false);
});

test("before 0025 the page is as it was; a failed read only leaves the records out", async () => {
  const { loadProgramPage } = require("../src/lib/program-home-data.ts");
  const error = console.error;
  const load = async (code) => {
    const db = recorder(TABLES);
    const from = db.from.bind(db);
    db.from = (table) => {
      if (!["workouts", "pain_reports", "program_adjustments"].includes(table)) return from(table);
      const q = new Proxy({}, { get: (_, name) => (name === "then" ? (r) => r({ data: null, error: { code } }) : () => q) });
      return q;
    };
    return loadProgramPage(db, { clientId: CLIENT, programId: null, lang: "en", base: "/dashboard", readOnly: false, fallbackName: "x", now: NOW });
  };
  const written = [];
  console.error = (...args) => written.push(args);
  try {
    const missing = await load("PGRST205");
    assert.deepEqual(missing.records, { ready: false, workouts: [], pain: [], daily: [] });
    assert.equal(missing.program.days[0].exercises.length, 1);
    assert.deepEqual(written, [], "a database without 0025 is normal");
    assert.equal((await load("57014")).records.ready, true);
    assert.equal(written.length, 3);
  } finally {
    console.error = error;
  }
});

test("another month, and no program at all", async () => {
  const november = html((await loadWith(TABLES, { programId: NOV })).page);
  assert.ok(november.includes("This is your November program."));
  assert.match(november, /href="\/dashboard"[^>]*data-twa-back|data-twa-back[^>]*href="\/dashboard"/);
  assert.ok(november.includes("Back to December"));
  assert.match(november, /data-twa-programs-open/, "and the way to every other month");
  const single = html((await loadWith({ ...TABLES, programs: [TABLES.programs[0]] })).page);
  assert.doesNotMatch(single, /data-twa-programs-open|data-twa-back/, "one program: nothing to choose");

  const empty = { ...TABLES, programs: [], notifications: [] };
  const none = html((await loadWith(empty)).page);
  assert.ok(none.includes("Hi Deniz."));
  assert.doesNotMatch(none, /data-twa-day=|data-twa-programs-open|data-twa-week-strip/);

  const staff = html((await loadWith({ ...empty, profiles: [{ ...TABLES.profiles[0], role: "admin" }] })).page, { lang: "tr" });
  assert.match(staff, new RegExp(`href="/admin/clients/${CLIENT}/programs/new"`));
});

// ---------------------------------------------------------------------------
// The menu: the last tab, on every client page

test("the menu is the last tab, with the initials as its icon; the staff preview has none", async () => {
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "next/navigation") return { usePathname: () => "/dashboard/progress", useRouter: () => ({}) };
    if (request === "next/link") return { __esModule: true, default: ({ prefetch, ...rest }) => (void prefetch, React.createElement("a", rest)), useLinkStatus: () => ({ pending: false }) };
    if (request === "@/app/dashboard/actions") return {};
    return original.call(this, request, parent, main);
  };
  const file = require.resolve("../src/components/client-home/client-shell.tsx");
  delete require.cache[file];
  delete require.cache[require.resolve("../src/components/client-home/use-fresh.ts")];
  let Shell;
  try {
    Shell = require(file).default;
  } finally {
    Module._load = original;
  }
  const { loadClientMenu } = require("../src/lib/program-home-data.ts");
  const db = recorder(TABLES);
  const menu = await loadClientMenu(db, CLIENT, "en", TABLES.profiles[0], "deniz", NOW);
  assert.deepEqual([menu.client.name, menu.client.initials, menu.client.since, menu.client.staff], ["Deniz Çelik", "DÇ", "November 2026", false]);
  assert.deepEqual(menu.programs.map((p) => [p.id, p.now, p.workouts]), [[DEC, true, 0], [NOV, false, 0]]);
  assert.deepEqual(menu.forget, [DEC, NOV]);
  for (const call of db.calls) assert.equal(call.filters.client_id, CLIENT, call.table);
  const tabs = ["program", "progress", "nutrition"].map((id) => ({ id, href: `/dashboard/${id}`, label: id }));
  const shell = (props) => renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(Shell, { base: "/dashboard", tabs, label: "Pages", lang: "en", ...props }, "page")));
  const out = shell({ menu });
  assert.match(out, /data-twa-tabs="4"/);
  assert.match(out, /<button[^>]*aria-haspopup="dialog"[^>]*data-twa-menu[^>]*>[\s\S]*DÇ[\s\S]*Menu<\/span><\/span><\/button><\/div><\/nav>/, "the last one in the row");
  const preview = shell({ preview: true });
  assert.doesNotMatch(preview, /data-twa-menu|DÇ/);
  assert.match(preview, /data-twa-tabs="3"/);
  // Nothing is recorded for staff, and nothing of theirs leaves a phone.
  const staff = await loadClientMenu(recorder(TABLES), CLIENT, "en", { ...TABLES.profiles[0], role: "admin" }, "x", NOW);
  assert.deepEqual([staff.programs[0].workouts, staff.forget], [null, []]);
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
  assert.match(read("app/admin/fms/actions.ts"), /fmsSettingsProblem\(input\)/);
});

test("staff get to their own program and back", () => {
  assert.match(read("app/admin/admin-header.tsx"), /<StaffMenu/, "one menu, on every width");
  assert.match(read("app/admin/staff-menu.tsx"), /href="\/dashboard"/);
  assert.match(read("components/client-home/account-menu.tsx"), /client\.staff && \(\s*<Link href="\/admin"/);
});
