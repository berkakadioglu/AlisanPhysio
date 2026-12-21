/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
// Where a client's address leads, what it shows in a chat, and the messages with it.
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { resolveClientAddress } = require("../src/lib/client-address-server.ts");
const { clientAddressMetadata, homePicture, pictureFor } = require("../src/lib/share-picture.ts");
const { parseClientAddress } = require("../src/lib/client-address.ts");
const messages = require("../src/lib/sign-in-messages.ts");
const { checkUsernameFor, loadUsername } = require("../src/lib/client-username.ts");

const DENIZ = "11111111-1111-4111-8111-111111111111";
const ADA = "22222222-2222-4222-8222-222222222222";
const PROFILES = [
  { id: DENIZ, role: "client", username: "deniz-celik", full_name: "Deniz Çelik", timezone: "Europe/Istanbul" },
  { id: ADA, role: "client", username: "ada-lovelace", full_name: "Ada Lovelace", timezone: null },
  { id: "coach", role: "admin", username: null, full_name: "Alişan", timezone: null },
];
const PROGRAMS = [
  { id: "nov", kind: "client", client_id: DENIZ, month_start_date: "2026-11-01" },
  { id: "dec", kind: "client", client_id: DENIZ, month_start_date: "2026-12-01" },
  { id: "jan", kind: "client", client_id: DENIZ, month_start_date: "2027-01-01" },
];

/** Enough of supabase-js to filter rows the way RLS would for `viewer`; `missing`: before 0024. */
function database(viewer, { missing = false } = {}) {
  const reads = [];
  const staff = viewer?.role === "admin";
  return {
    reads,
    from(table) {
      reads.push(table);
      let rows = table === "profiles" ? PROFILES.filter((p) => staff || p.id === viewer?.userId) : PROGRAMS.filter((p) => staff || p.client_id === viewer?.userId);
      let error = null;
      const uses = (column) => {
        if (missing && column.includes("username")) error = { code: "42703" };
      };
      const query = {
        select: (columns) => (uses(columns), query),
        eq: (column, value) => (uses(column), (rows = rows.filter((r) => r[column] === value)), query),
        like: (column, pattern) => (uses(column), (rows = rows.filter((r) => String(r[column] ?? "").startsWith(pattern.slice(0, -1)))), query),
        maybeSingle: async () => (error ? { data: null, error } : { data: rows[0] ?? null, error: null }),
        returns: async () => (error ? { data: null, error } : { data: rows, error: null }),
      };
      return query;
    },
  };
}
const NOW = new Date("2026-12-10T12:00:00Z");
const deniz = { userId: DENIZ, role: "client", language: "tr" };
const ada = { userId: ADA, role: "client", language: "en" };
const coach = { userId: "coach", role: "admin", language: "tr" };
const at = (viewer, address, options) => {
  const db = database(viewer, options);
  return resolveClientAddress(db, viewer, parseClientAddress(address.split("/")), NOW).then((target) => ({ target, reads: db.reads }));
};

test("signed out: the same screen for every name, and nothing is looked up", async () => {
  for (const address of ["deniz-celik/december-2026", "nobody-here/december-2026", "nobody-here"]) {
    const { target, reads } = await at(null, address);
    assert.deepEqual(target, { kind: "sign-in" });
    assert.deepEqual(reads, []);
  }
});

test("signed in as that client: the month, or home when it is now or does not exist", async () => {
  for (const [address, path] of [
    ["deniz-celik", "/dashboard"],
    ["deniz-celik/december-2026", "/dashboard"],
    ["deniz-celik/aralik-2026", "/dashboard"],
    ["deniz-celik/november-2026", "/dashboard/nov"],
    ["deniz-celik/ocak-2027", "/dashboard/jan"],
    ["deniz-celik/march-2024", "/dashboard"],
  ]) assert.deepEqual((await at(deniz, address)).target, { kind: "go", path }, address);
});

test("staff: that client's view as client; an unknown name is not found", async () => {
  assert.deepEqual((await at(coach, "deniz-celik/november-2026")).target, { kind: "go", path: `/admin/clients/${DENIZ}/view/nov` });
  assert.deepEqual((await at(coach, "deniz-celik")).target, { kind: "go", path: `/admin/clients/${DENIZ}/view` });
  assert.deepEqual((await at(coach, "nobody-here")).target, { kind: "not-found" });
});

test("somebody else: told who they are, the same for a name nobody has", async () => {
  const known = (await at(ada, "deniz-celik/december-2026")).target;
  assert.deepEqual(known, { kind: "other", name: "Ada Lovelace" });
  assert.deepEqual((await at(ada, "nobody-here/december-2026")).target, known);
});

test("a staff policy that lets everything through still finds only the client's own row", async () => {
  // As if RLS gave Ada every profile: the query itself has to name her.
  const all = database(coach);
  const target = await resolveClientAddress(all, ada, parseClientAddress(["deniz-celik"]), NOW);
  assert.equal(target.kind, "other");
});

test("before migration 0024 no address belongs to anybody, and nothing breaks", async () => {
  assert.equal((await at(deniz, "deniz-celik", { missing: true })).target.kind, "other");
  assert.equal((await at(coach, "deniz-celik", { missing: true })).target.kind, "not-found");
  assert.equal(await loadUsername(database(coach, { missing: true }), DENIZ), null);
  assert.deepEqual(await checkUsernameFor(database(coach, { missing: true }), "new-name"), { state: "unavailable" });
});

test("the username field: free, taken with the next free one, one's own, invalid", async () => {
  const db = () => database(coach);
  assert.deepEqual(await checkUsernameFor(db(), "new-name"), { state: "free" });
  assert.deepEqual(await checkUsernameFor(db(), "deniz-celik"), { state: "taken", suggestion: "deniz-celik-2" });
  assert.deepEqual(await checkUsernameFor(db(), "deniz-celik", DENIZ), { state: "free" });
  for (const bad of ["deniz", "Deniz-Celik", "membership-inactive", ""]) assert.deepEqual(await checkUsernameFor(db(), bad), { state: "invalid" }, bad);
  assert.equal(await loadUsername(db(), DENIZ), "deniz-celik");
  assert.equal(await loadUsername(db(), "coach"), null);
});

test("the preview in a chat: the month in the language of its word, no name, never indexed", () => {
  const en = clientAddressMetadata(parseClientAddress(["berka-kadioglu", "december-2026"]), "en");
  assert.equal(en.openGraph.title, "Your December program is ready");
  assert.equal(en.openGraph.description, "Tap to open it on your phone.");
  assert.equal(en.openGraph.images[0].url, "/preview/december-2026");
  assert.deepEqual([en.openGraph.images[0].width, en.openGraph.images[0].height], [1200, 630]);
  assert.deepEqual(en.robots, { index: false, follow: false });
  const tr = clientAddressMetadata(parseClientAddress(["berka-kadioglu", "aralik-2026"]), "tr");
  assert.equal(tr.openGraph.title, "Aralık programın hazır");
  assert.equal(tr.openGraph.images[0].url, "/preview/aralik-2026");
  const nobody = clientAddressMetadata(parseClientAddress(["nobody-here", "december-2026"]), "en");
  assert.deepEqual(nobody, en, "the same for every name");
  assert.doesNotMatch(JSON.stringify(en), /berka|kadioglu/i);
  const bare = clientAddressMetadata(parseClientAddress(["berka-kadioglu"]), "tr");
  assert.equal(bare.openGraph.images[0].url, "/preview/program-tr");
});

test("pictures: one address each, words of at most two lines", () => {
  assert.deepEqual(pictureFor("december-2026"), { lines: ["December", "program"], number: "12" });
  assert.deepEqual(pictureFor("ocak-2027"), { lines: ["Ocak", "programı"], number: "1" });
  assert.deepEqual(pictureFor("home-tr"), homePicture("tr"));
  for (const bad of ["December-2026", "december-26", "home", "home-de", "x", "program-en-x", "constructor"]) assert.equal(pictureFor(bad), null, bad);
});

test("the messages: the password is never next to the link", () => {
  const client = { lang: "tr", fullName: "Deniz Çelik", username: "deniz-celik", email: "deniz@example.com" };
  const link = messages.linkMessage(client);
  const account = messages.accountMessage({ ...client, password: "kettlebell-maple-427" });
  assert.equal(link, "Selam Deniz, programın her ay bu sayfada:\nhttps://trainwithalisan.com/deniz-celik\nKullanıcı adın ve şifren bir sonraki mesajda.");
  assert.equal(account, "Kullanıcı adı: deniz-celik\nŞifre: kettlebell-maple-427\nBir kez giriş yapman yeterli.");
  assert.doesNotMatch(account, /https?:/);
  assert.equal(
    messages.reminderMessage({ ...client, lang: "en" }),
    "Hi Deniz, your program is on this page every month:\nhttps://trainwithalisan.com/deniz-celik\nUsername: deniz-celik",
  );
  const before = { ...client, lang: "en", username: null, fullName: null };
  assert.equal(messages.reminderMessage(before), "Hi, your program is on this page every month:\nhttps://trainwithalisan.com/login\nEmail: deniz@example.com");
});
