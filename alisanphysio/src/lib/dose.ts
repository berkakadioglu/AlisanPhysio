/**
 * Reading a Reps / time text (the editor's presets and "Each side", and the
 * client's workout mode share this one parser). Pure and dependency-free, so
 * client components, the server and the Node tests can all load it. The editor
 * helpers that WRITE the text stay in app/admin/editor/dose.ts (which
 * re-exports this parser).
 */

// Storage keeps whatever was typed; the presets write plain hyphens
// ("8-12 reps each side"); labels and the dose pill may show an en dash.

/**
 * What a Reps / time text means. `reps` / `time` / `hold` are ranges with a
 * plain hyphen ("8-12"). `free`: not read, so its text is shown as it was typed.
 */
export type ParsedDose =
  | { kind: "reps"; reps: string; low: number; high: number; side: boolean }
  | {
      kind: "reps_hold";
      reps: string;
      low: number;
      high: number;
      hold: string;
      holdUnit: "sec" | "min";
      side: boolean;
    }
  | { kind: "time"; time: string; unit: "sec" | "min"; low: number; high: number; side: boolean }
  | { kind: "free"; text: string; side: boolean };

// "each side", "/side", "per side", and the Turkish "her iki taraf" (ed.chip.eachSide).
// "İ" is spelled out: it is not the capital of "i" for a regular expression.
const SIDE_PHRASE =
  "(?:(?<!\\p{L})each\\s+side(?!\\p{L})|\\/\\s*side(?!\\p{L})|(?<!\\p{L})per\\s+side(?!\\p{L})|(?<!\\p{L})her\\s+[iİ]k[iİ]\\s+taraf(?:a|ta|tan)?(?!\\p{L})|\\/\\s*taraf(?!\\p{L}))";
export const SIDE_ANY = new RegExp(SIDE_PHRASE, "iu");
export const SIDE_ALL = new RegExp(`\\s*${SIDE_PHRASE}`, "giu");
const SIDE_AT_END = new RegExp(`[\\s,;·–—-]*${SIDE_PHRASE}[\\s.]*$`, "iu");

// A whole number, never a part of one: nothing of it stands before or after ("45", "2,5" and "1.5.2" are not cut).
const NUM = "(?<!\\d|\\d[.,])(\\d+(?:\\.\\d+)?)(?!\\d|[.,]\\d)";
const RANGE = `${NUM}(?:\\s*-\\s*${NUM})?`;
const REPS_WORD = "(?:reps?t?|tekrar)";
const SEC_WORD = "(?:s|secs?|seconds?|sn|saniye)";
const MIN_WORD = "(?:mins?|minutes?|dk|dakika)";
// "45 sec", "45sec", "45-second"
const UNIT = `\\s*-?\\s*(${SEC_WORD}|${MIN_WORD})`;
const HOLD_WORD = "(?:holds?|bekle(?:me)?)";
// What stands between the reps and their hold: a word, or a sign. Without either it is one amount.
// (A dash is only a sign after the word: "20-30 sec hold" is a range.)
const BETWEEN = `(?:\\s*${REPS_WORD}\\s*[-,+·]?\\s*(?:with\\s+(?:an?\\s+)?)?|\\s*[,+·]\\s*(?:with\\s+(?:an?\\s+)?)?|\\s+with\\s+(?:an?\\s+)?)`;

const REPS_RE = new RegExp(`^${RANGE}\\s*${REPS_WORD}?$`, "u");
// "45 sec", "45 sec hold", "hold for 45 sec"
const TIME_RE = new RegExp(`^${RANGE}${UNIT}(?:\\s*${HOLD_WORD})?$`, "u");
const HOLD_TIME_RE = new RegExp(`^${HOLD_WORD}\\s+(?:for\\s+)?${RANGE}${UNIT}$`, "u");
// "8 reps, 3 sec hold" / "8 reps with a 3 sec hold" / "8 reps — 3-5 sec hold"
const HOLD_AFTER_RE = new RegExp(`^${RANGE}${BETWEEN}${RANGE}${UNIT}\\s*${HOLD_WORD}$`, "u");
// "8 reps hold for 3 sec" / "8 reps, hold 3-5 sec"
const HOLD_FOR_RE = new RegExp(`^${RANGE}\\s*${REPS_WORD}?\\s*[-,+·]?\\s*${HOLD_WORD}\\s*(?:for\\s+)?${RANGE}${UNIT}$`, "u");
const SEC_ONLY = new RegExp(`^${SEC_WORD}$`, "u");

function range(lowText: string, highText: string | undefined) {
  const low = Number(lowText);
  const high = highText === undefined ? low : Number(highText);
  return { text: highText === undefined ? lowText : `${lowText}-${highText}`, low, high };
}

const unitOf = (word: string): "sec" | "min" => (SEC_ONLY.test(word) ? "sec" : "min");

/**
 * Read a Reps / time text. Case-insensitive; en / em dashes count as a
 * hyphen; "rep", "reps" and the typo "repst" are optional; sec / secs /
 * seconds / "secs." are seconds, min / mins / minutes are minutes (and the
 * Turkish tekrar / sn / dk); "each side" and "/side" set `side`. One amount
 * that is held ("45 sec hold") is a time. The digits that come out are the
 * digits that went in: whatever it can't read that way is `free`, the text as
 * it was typed. Only an "each side" at its very end is taken off (`side`), the
 * screens say it themselves; anywhere else it stays in the text.
 */
export function parseDose(text: string | null | undefined): ParsedDose {
  const raw = text ?? "";
  const side = SIDE_ANY.test(raw);
  const s = raw
    .replace(/İ/g, "i")
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    // A space, so that "10/side5" never becomes one number.
    .replace(SIDE_ALL, " ")
    // A full stop that is not a decimal point ("20-30. secs", "secs.").
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+(?=[,;·])/g, "")
    .replace(/[\s,;·]+$/u, "")
    .trim();

  let m = REPS_RE.exec(s);
  if (m) {
    const r = range(m[1], m[2]);
    return { kind: "reps", reps: r.text, low: r.low, high: r.high, side };
  }
  m = TIME_RE.exec(s) ?? HOLD_TIME_RE.exec(s);
  if (m) {
    const r = range(m[1], m[2]);
    return { kind: "time", time: r.text, unit: unitOf(m[3]), low: r.low, high: r.high, side };
  }
  m = HOLD_AFTER_RE.exec(s) ?? HOLD_FOR_RE.exec(s);
  if (m) {
    const r = range(m[1], m[2]);
    const h = range(m[3], m[4]);
    return { kind: "reps_hold", reps: r.text, low: r.low, high: r.high, hold: h.text, holdUnit: unitOf(m[5]), side };
  }
  return { kind: "free", text: raw.replace(SIDE_AT_END, "").replace(/\s+/g, " ").trim(), side };
}
