/**
 * Reading a Reps / time text (the editor's presets and "Each side", and the
 * client's workout mode share this one parser). Pure and dependency-free, so
 * client components, the server and the Node tests can all load it. The editor
 * helpers that WRITE the text stay in app/admin/editor/dose.ts (which
 * re-exports this parser).
 */

// Storage keeps whatever was typed; the presets write plain hyphens
// ("8-12 reps each side"); labels and the dose pill may show an en dash.

/** What a Reps / time text means. `reps` / `time` / `hold` are ranges with a plain hyphen ("8-12"). */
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
const SIDE_PHRASE =
  "(?:(?<!\\p{L})each\\s+side(?!\\p{L})|\\/\\s*side(?!\\p{L})|(?<!\\p{L})per\\s+side(?!\\p{L})|(?<!\\p{L})her\\s+iki\\s+taraf(?:a|ta|tan)?(?!\\p{L})|\\/\\s*taraf(?!\\p{L}))";
export const SIDE_ANY = new RegExp(SIDE_PHRASE, "iu");
export const SIDE_ALL = new RegExp(`\\s*${SIDE_PHRASE}`, "giu");

const NUM = "(\\d+(?:\\.\\d+)?)";
const RANGE = `${NUM}(?:\\s*-\\s*${NUM})?`;
const REPS_WORD = "(?:reps?t?|tekrar)";
const SEC_WORD = "(?:s|secs?|seconds?|sn|saniye)";
const MIN_WORD = "(?:mins?|minutes?|dk|dakika)";
const UNIT = `(${SEC_WORD}|${MIN_WORD})`;
const HOLD_WORD = "(?:hold|bekleme)";

const REPS_RE = new RegExp(`^${RANGE}\\s*${REPS_WORD}?$`, "u");
const TIME_RE = new RegExp(`^${RANGE}\\s*${UNIT}$`, "u");
// "8 reps, 3 sec hold" / "8 reps with a 3 sec hold"
const HOLD_AFTER_RE = new RegExp(
  `^${RANGE}\\s*${REPS_WORD}?\\s*[,+·]?\\s*(?:with\\s+(?:an?\\s+)?)?${RANGE}\\s*${UNIT}\\s*${HOLD_WORD}$`,
  "u",
);
// "8 reps hold for 3 sec" / "8 reps, hold 3-5 sec"
const HOLD_FOR_RE = new RegExp(
  `^${RANGE}\\s*${REPS_WORD}?\\s*[,+·]?\\s*${HOLD_WORD}\\s*(?:for\\s+)?${RANGE}\\s*${UNIT}$`,
  "u",
);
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
 * Turkish tekrar / sn / dk); "each side" and "/side" set `side`. Anything it
 * cannot read is `free` (the text without the side phrase).
 */
export function parseDose(text: string | null | undefined): ParsedDose {
  const raw = text ?? "";
  const side = SIDE_ANY.test(raw);
  const s = raw
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    .replace(SIDE_ALL, "")
    // A full stop that is not a decimal point ("20-30. secs", "secs.").
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[\s,;·]+$/u, "")
    .trim();

  let m = REPS_RE.exec(s);
  if (m) {
    const r = range(m[1], m[2]);
    return { kind: "reps", reps: r.text, low: r.low, high: r.high, side };
  }
  m = TIME_RE.exec(s);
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
  const free = raw.replace(SIDE_ALL, "").replace(/\s+/g, " ").trim();
  return { kind: "free", text: free, side };
}
