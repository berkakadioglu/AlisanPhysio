/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const zlib = require("node:zlib");
const Module = require("node:module");

// The PDF fonts are read relative to the app root (as in the deployed function).
process.chdir(path.join(__dirname, ".."));

const build = require("../src/lib/pdf/build.ts");
const delivery = require("../src/lib/pdf/delivery.ts");
const protocol = require("../src/lib/pdf-export-protocol.ts");
const { t } = require("../src/lib/i18n.ts");

const TITLE = "Şubat 2027 – Kalça & Omurga İyileştirme";
const TOKEN = "a1b2c3d4e5f60718";
const PROGRAM = "11111111-1111-4111-8111-111111111111";
const LIB = "lib-1";

/** Decompressed ToUnicode CMaps (they map glyphs back to text for copy/search). */
function toUnicodeMaps(buf) {
  const s = buf.toString("latin1");
  const maps = [];
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const end = s.indexOf("endstream", start);
    try {
      const text = zlib.inflateSync(buf.subarray(start, end), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString("latin1");
      if (text.includes("begincmap")) maps.push(text);
    } catch {
      // not a deflated stream
    }
  }
  return maps;
}

/**
 * Every code point the ToUnicode CMaps map a glyph to. Only destinations count:
 * bfchar pairs, bfrange arrays, and plain bfrange triples. (The source side is
 * glyph ids, which can look like code points.) Tokens stay on their line.
 */
function mappedCodes(buf) {
  const codes = new Set();
  for (const cmap of toUnicodeMaps(buf)) {
    for (const [, block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, dst] of block.matchAll(/<[0-9a-fA-F]+>[ \t]*<([0-9a-fA-F]+)>/g)) codes.add(dst.toUpperCase());
    }
    for (const [, block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const [, array] of block.matchAll(/\[([^\]]*)\]/g)) {
        for (const [, dst] of array.matchAll(/<([0-9a-fA-F]+)>/g)) codes.add(dst.toUpperCase());
      }
      const plain = block.replace(/\[[^\]]*\]/g, "");
      for (const [, dst] of plain.matchAll(/<[0-9a-fA-F]+>[ \t]+<[0-9a-fA-F]+>[ \t]+<([0-9a-fA-F]+)>/g)) {
        codes.add(dst.toUpperCase());
      }
    }
  }
  return codes;
}

/** True when some glyph in the PDF's text layer maps to this code point (hex, any case). */
function mapsTo(buf, hex) {
  return mappedCodes(buf).has(hex.toUpperCase());
}

/** Load an export route with requireStaff() returning `db`. A fresh module per database. */
function loadRoute(file, db) {
  const original = Module._load;
  Module._load = function (request, parent, main) {
    if (request === "@/lib/admin-auth") return { requireStaff: async () => ({ supabase: db }) };
    return original.call(this, request, parent, main);
  };
  try {
    const route = path.join(__dirname, "..", "src", "app", "admin", "export", ...file.split("/"));
    delete require.cache[require.resolve(route)];
    return require(route);
  } finally {
    Module._load = original;
  }
}

test("file names: a client programme is named after the client's first name and the month, in the PDF's language", () => {
  const client = (lang, firstName, extra = {}) =>
    build.pdfFileName({ kind: "client", lang, firstName, monthStart: "2026-11-01", title: "Kasım 2026", ...extra });
  assert.deepEqual(client("en", "Deniz Yılmaz"), {
    unicode: "Train with Alisan - Deniz - November 2026.pdf",
    ascii: "Train with Alisan - Deniz - November 2026.pdf",
  });
  // Turkish month name; the ASCII fallback folds ş/ı/ğ/İ.
  assert.deepEqual(client("tr", "Ayşe Işıl Öztürk-Çağlayan"), {
    unicode: "Train with Alisan - Ayşe - Kasım 2026.pdf",
    ascii: "Train with Alisan - Ayse - Kasim 2026.pdf",
  });
  assert.deepEqual(build.pdfFileName({ kind: "client", lang: "tr", firstName: "İrem Şahin", monthStart: "2027-02-01" }), {
    unicode: "Train with Alisan - İrem - Şubat 2027.pdf",
    ascii: "Train with Alisan - Irem - Subat 2027.pdf",
  });
  // Only the first word of profiles.full_name, whatever the spacing.
  assert.equal(build.firstNameOf("  Ayşe   Işıl  Öztürk "), "Ayşe");
  assert.equal(build.firstNameOf(null), "");
});

test("file names: a missing (or unusable) first name leaves its segment out", () => {
  for (const firstName of [null, undefined, "", "   "]) {
    assert.deepEqual(build.pdfFileName({ kind: "client", lang: "en", firstName, monthStart: "2026-11-01" }), {
      unicode: "Train with Alisan - November 2026.pdf",
      ascii: "Train with Alisan - November 2026.pdf",
    }, JSON.stringify(firstName));
  }
  assert.equal(
    build.pdfFileName({ kind: "client", lang: "tr", firstName: null, monthStart: "2026-11-01" }).unicode,
    "Train with Alisan - Kasım 2026.pdf",
  );
  // A name with no ASCII letters keeps its real spelling and drops out of the ASCII name only.
  assert.deepEqual(build.pdfFileName({ kind: "client", lang: "en", firstName: "Дмитрий", monthStart: "2026-11-01" }), {
    unicode: "Train with Alisan - Дмитрий - November 2026.pdf",
    ascii: "Train with Alisan - November 2026.pdf",
  });
});

test("file names: catalogue programmes and saved days carry their title and the PDF language", () => {
  assert.deepEqual(build.pdfFileName({ kind: "catalog", lang: "tr", title: TITLE }), {
    unicode: "Train with Alisan - Şubat 2027 – Kalça & Omurga İyileştirme (TR).pdf",
    ascii: "Train with Alisan - Subat 2027 - Kalca & Omurga Iyilestirme (TR).pdf",
  });
  assert.deepEqual(build.pdfFileName({ kind: "catalog", lang: "en", title: "Return to running" }), {
    unicode: "Train with Alisan - Return to running (EN).pdf",
    ascii: "Train with Alisan - Return to running (EN).pdf",
  });
  assert.deepEqual(build.pdfFileName({ kind: "template", lang: "en", title: "Upper body A" }), {
    unicode: "Train with Alisan - Upper body A (EN).pdf",
    ascii: "Train with Alisan - Upper body A (EN).pdf",
  });
  // A blank title falls back in the export language.
  assert.deepEqual(build.pdfFileName({ kind: "template", lang: "tr", title: "  " }), {
    unicode: "Train with Alisan - Kayıtlı gün (TR).pdf",
    ascii: "Train with Alisan - Kayitli gun (TR).pdf",
  });
  // A title with no letters or digits falls back too.
  assert.deepEqual(build.pdfFileName({ kind: "catalog", lang: "en", title: " – & " }), {
    unicode: "Train with Alisan - Program (EN).pdf",
    ascii: "Train with Alisan - Program (EN).pdf",
  });
  // Characters a file system refuses are dropped; the title is capped at 80 code points.
  assert.equal(
    build.pdfFileName({ kind: "catalog", lang: "en", title: 'Hip / knee: "rehab"? <v2>|*' }).unicode,
    "Train with Alisan - Hip knee rehab v2 (EN).pdf",
  );
  const long = build.pdfFileName({ kind: "catalog", lang: "tr", title: "ş".repeat(200) });
  assert.equal(long.unicode, `Train with Alisan - ${"ş".repeat(80)} (TR).pdf`);
  assert.equal(long.ascii, `Train with Alisan - ${"s".repeat(80)} (TR).pdf`);
  // A client programme without a month (never stored, but possible in a POST) uses its title.
  assert.equal(
    build.pdfFileName({ kind: "client", lang: "en", firstName: "Deniz", monthStart: null, title: "Shoulder block" }).unicode,
    "Train with Alisan - Shoulder block (EN).pdf",
  );
});

test("file names: the phone variant appends (Phone) / (Telefon); a4 is the default", () => {
  const base = { kind: "client", firstName: "Deniz", monthStart: "2026-11-01" };
  assert.deepEqual(build.pdfFileName({ ...base, lang: "en", variant: "phone" }), {
    unicode: "Train with Alisan - Deniz - November 2026 (Phone).pdf",
    ascii: "Train with Alisan - Deniz - November 2026 (Phone).pdf",
  });
  assert.deepEqual(build.pdfFileName({ ...base, lang: "tr", variant: "phone" }), {
    unicode: "Train with Alisan - Deniz - Kasım 2026 (Telefon).pdf",
    ascii: "Train with Alisan - Deniz - Kasim 2026 (Telefon).pdf",
  });
  assert.deepEqual(
    build.pdfFileName({ kind: "template", lang: "en", title: "Upper body A", variant: "phone" }),
    { unicode: "Train with Alisan - Upper body A (EN) (Phone).pdf", ascii: "Train with Alisan - Upper body A (EN) (Phone).pdf" },
  );
  assert.deepEqual(build.pdfFileName({ ...base, lang: "en" }), build.pdfFileName({ ...base, lang: "en", variant: "a4" }));
});

test("file names: the ASCII fallback (iPad Safari uses it) is the same readable name, transliterated", () => {
  const client = (lang, firstName, variant) => build.pdfFileName({ kind: "client", lang, firstName, monthStart: "2026-11-01", variant }).ascii;
  assert.equal(client("tr", "Deniz"), "Train with Alisan - Deniz - Kasim 2026.pdf");
  assert.equal(client("en", "Deniz", "phone"), "Train with Alisan - Deniz - November 2026 (Phone).pdf");
  // ç→c ğ→g ı→i İ→I ö→o ş→s ü→u (and capitals).
  assert.equal(client("tr", "Çağrı"), "Train with Alisan - Cagri - Kasim 2026.pdf");
  assert.equal(client("tr", "Şükrü"), "Train with Alisan - Sukru - Kasim 2026.pdf");
  assert.equal(client("tr", "İlknur"), "Train with Alisan - Ilknur - Kasim 2026.pdf");
  assert.equal(client("tr", "Gözde"), "Train with Alisan - Gozde - Kasim 2026.pdf");
  // Other accents fold too; anything else outside printable ASCII is removed.
  assert.equal(client("en", "Zoë"), "Train with Alisan - Zoe - November 2026.pdf");
  assert.equal(build.pdfFileName({ kind: "catalog", lang: "en", title: "Hip 💪 “reset” × 2" }).ascii, "Train with Alisan - Hip reset x 2 (EN).pdf");
  for (const name of [client("tr", "Ayşe Işıl"), build.pdfFileName({ kind: "catalog", lang: "tr", title: TITLE, variant: "phone" }).ascii]) {
    assert.match(name, /^[\x20-\x7e]+$/, name);
  }
});

test("file names: editor exports pick their naming from kind + month", () => {
  assert.equal(build.pdfKindFor("template", "2026-11-01"), "template");
  assert.equal(build.pdfKindFor("program", "2026-11-01"), "client");
  assert.equal(build.pdfKindFor(undefined, "2026-11-01"), "client");
  assert.equal(build.pdfKindFor("program", null), "catalog");
  assert.equal(build.pdfKindFor("program", "2026-11-15"), "catalog", "not a month start");
});

test("Content-Disposition: the ASCII fallback plus the real UTF-8 name, always a valid header", () => {
  const catalogue = delivery.contentDisposition("inline", build.pdfFileName({ kind: "catalog", lang: "tr", title: TITLE }));
  assert.equal(protocol.filenameFromDisposition(catalogue), "Train with Alisan - Şubat 2027 – Kalça & Omurga İyileştirme (TR).pdf");
  assert.match(catalogue, /^inline; filename="Train with Alisan - Subat 2027 - Kalca & Omurga Iyilestirme \(TR\)\.pdf"; /);
  assert.match(catalogue, /%28TR%29\.pdf$/, "parentheses are RFC 5987 encoded");

  const names = build.pdfFileName({ kind: "client", lang: "tr", firstName: "Şevval", monthStart: "2027-02-01" });
  const header = delivery.contentDisposition("attachment", names);
  assert.equal(
    header,
    `attachment; filename="Train with Alisan - Sevval - Subat 2027.pdf"; filename*=UTF-8''Train%20with%20Alisan%20-%20%C5%9Eevval%20-%20%C5%9Eubat%202027.pdf`,
  );
  assert.match(header, /^[\x20-\x7e]+$/, "printable ASCII only");
  assert.equal(protocol.filenameFromDisposition(header), names.unicode);
  assert.doesNotThrow(() => new Headers({ "Content-Disposition": header }));
});

test("Content-Disposition: RFC 5987 encodes ' ( ) * and neutralises characters that could break the header", () => {
  assert.equal(delivery.encodeRfc5987("a'b()*!~"), "a%27b%28%29%2A!~");
  assert.equal(
    delivery.contentDisposition("inline", { ascii: "x.pdf", unicode: "train-with-alisan_a'b(c)d*e-tr.pdf" }),
    `inline; filename="x.pdf"; filename*=UTF-8''train-with-alisan_a%27b%28c%29d%2Ae-tr.pdf`,
  );
  for (const evil of ['a"b.pdf', "a\r\nSet-Cookie: x=1", "a\\b.pdf", "a\u0000b", 'new\nline"quote\\back/slash', "\u0001"]) {
    const header = delivery.contentDisposition("attachment", { ascii: evil, unicode: evil });
    assert.match(header, /^[\x20-\x7e]+$/, `printable for ${JSON.stringify(evil)}`);
    assert.equal(header.split('"').length, 3, `one quoted filename for ${JSON.stringify(evil)}`);
    assert.doesNotThrow(() => new Headers({ "Content-Disposition": header }));
  }
});

test("Content-Disposition: a plain string gives the same header as before", () => {
  assert.equal(
    delivery.contentDisposition("inline", "train-with-alisan_october-2026-en.pdf"),
    `inline; filename="train-with-alisan_october-2026-en.pdf"; filename*=UTF-8''train-with-alisan_october-2026-en.pdf`,
  );
  assert.equal(delivery.contentDisposition("attachment", 'a"b.pdf'), `attachment; filename="ab.pdf"; filename*=UTF-8''ab.pdf`);
  assert.equal(delivery.contentDisposition("attachment", ""), `attachment; filename="document.pdf"; filename*=UTF-8''document.pdf`);
});

// ---- Editor export (POST) ----------------------------------------------------

/** A fake database that answers the editor export's exercise_library lookup. */
function libraryDb() {
  return {
    from(table) {
      const q = {
        select() { return q; },
        in() { return q; },
        async returns() {
          return { data: table === "exercise_library" ? [{ id: LIB, youtube_url: null }] : [], error: null };
        },
      };
      return q;
    },
  };
}

async function postExport(body) {
  const { POST } = loadRoute("program/route.ts", libraryDb());
  return POST(
    new Request("http://localhost/admin/export/program", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const EDITOR_BODY = {
  lang: "tr",
  title: "Şubat 2027",
  clientName: "Ayşe Işıl Öztürk-Çağlayan",
  monthStart: "2027-02-01",
  notes: null,
  days: [
    {
      title: "Gün 1",
      exercises: [
        { name: "Kalça açılımı", sets: 2, reps: "10", instructions: "Yavaş yapın.", media_url: null, library_id: null },
        { name: "Squat", sets: 3, reps: "8-10", instructions: null, media_url: null, library_id: LIB },
      ],
    },
  ],
};

test("editor export (tr): the client's first name and the Turkish month reach the file name, and the PDF carries the Turkish glyphs", async () => {
  const res = await postExport(EDITOR_BODY);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  const header = res.headers.get("content-disposition");
  assert.equal(
    header,
    `attachment; filename="Train with Alisan - Ayse - Subat 2027.pdf"; filename*=UTF-8''Train%20with%20Alisan%20-%20Ay%C5%9Fe%20-%20%C5%9Eubat%202027.pdf`,
  );
  assert.equal(protocol.filenameFromDisposition(header), "Train with Alisan - Ayşe - Şubat 2027.pdf");

  const pdf = Buffer.from(await res.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  // Ş (Şubat), ı (Işıl, açılımı), ş (Ayşe), ğ (Çağlayan), ç (Kalça), Ö (Öztürk).
  for (const hex of ["015E", "0131", "015F", "011F", "00E7", "00D6"]) {
    assert.ok(mapsTo(pdf, hex), `a glyph maps to U+${hex}`);
  }
});

test("editor export (en): no Turkish month name, so no Ş in the PDF", async () => {
  const res = await postExport({ ...EDITOR_BODY, lang: "en", title: "February 2027" });
  assert.equal(res.status, 200);
  assert.equal(
    res.headers.get("content-disposition"),
    `attachment; filename="Train with Alisan - Ayse - February 2027.pdf"; filename*=UTF-8''Train%20with%20Alisan%20-%20Ay%C5%9Fe%20-%20February%202027.pdf`,
  );
  const pdf = Buffer.from(await res.arrayBuffer());
  // The client's name is in the PDF too (its Ö is mapped), so the CMaps were read.
  assert.ok(mapsTo(pdf, "00D6"), "the CMaps were read (Öztürk)");
  assert.equal(mapsTo(pdf, "015E"), false, "no Ş when exporting in English");
});

test("editor export with no title: the fallback is in the export language, not the viewer's", async () => {
  assert.equal(t("tr", "ed.fallback.programme"), "Program");
  assert.equal(t("tr", "ed.fallback.savedDay"), "Kayıtlı gün");
  const days = [{ title: "", exercises: [{ name: "Wall slides", sets: 2, reps: "10" }] }];
  const cases = [
    [{ lang: "tr" }, "Train with Alisan - Program (TR).pdf"],
    [{ lang: "tr", kind: "template" }, "Train with Alisan - Kayıtlı gün (TR).pdf"],
    [{ lang: "en" }, "Train with Alisan - Program (EN).pdf"],
    [{ lang: "en", kind: "template" }, "Train with Alisan - Saved day (EN).pdf"],
    // An untitled client month is still named after the client and the month.
    [{ lang: "tr", monthStart: "2026-11-01", clientName: "Deniz Kaya" }, "Train with Alisan - Deniz - Kasım 2026.pdf"],
  ];
  for (const [over, expected] of cases) {
    const res = await postExport({ title: "   ", days, ...over });
    assert.equal(res.status, 200, JSON.stringify(over));
    assert.equal(protocol.filenameFromDisposition(res.headers.get("content-disposition")), expected, JSON.stringify(over));
  }
});

// ---- Saved programme download (GET) ------------------------------------------

test("saved programme download (tr): an ASCII header, the name in filename*, and the result cookie", async () => {
  const db = {
    from(table) {
      const q = {
        select() { return q; },
        eq() { return q; },
        is() { return q; },
        order() { return q; },
        async maybeSingle() {
          if (table === "programs")
            return {
              data: { id: PROGRAM, kind: "client", client_id: "c1", title: "Ekim 2026 – İtme", month_start_date: "2026-10-01", notes: null },
              error: null,
            };
          return { data: { full_name: "Şevval Işık" }, error: null };
        },
        async returns() {
          if (table === "program_days") return { data: [{ id: "d1", title: "Üst beden", order_index: 0 }], error: null };
          return {
            data: [{ name: "Duvar kaydırma", sets: 1, reps: "8-12", instructions: null, media_url: null, library_id: null, day_id: "d1", order_index: 0, exercise_library: null }],
            error: null,
          };
        },
      };
      return q;
    },
  };
  const { GET } = loadRoute("program/[id]/route.ts", db);
  const res = await GET(
    new Request(`http://localhost/admin/export/program/${PROGRAM}?lang=tr&download=1&token=${TOKEN}`),
    { params: Promise.resolve({ id: PROGRAM }) },
  );
  assert.equal(res.status, 200);
  const header = res.headers.get("content-disposition");
  assert.match(header, /^attachment; /);
  assert.match(header, /^[\x20-\x7e]+$/, "ASCII-only header");
  assert.equal(
    header,
    `attachment; filename="Train with Alisan - Sevval - Ekim 2026.pdf"; filename*=UTF-8''Train%20with%20Alisan%20-%20%C5%9Eevval%20-%20Ekim%202026.pdf`,
  );
  assert.equal(protocol.filenameFromDisposition(header), "Train with Alisan - Şevval - Ekim 2026.pdf");
  assert.equal(res.headers.get("set-cookie"), `pdf-export-${TOKEN}=ok; Path=/; Max-Age=120; SameSite=Lax`);
  // The client's name is Turkish too: its Ş reaches the PDF's text layer.
  assert.ok(mapsTo(Buffer.from(await res.arrayBuffer()), "015E"), "the client name's Ş is copyable");
});
