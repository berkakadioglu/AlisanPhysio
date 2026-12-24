import { coachingContent } from "@/lib/coaching-blocks";
import { parseDose, type ParsedDose } from "@/lib/dose";
import { inlineToPlain } from "@/lib/rich-text";

/** The most sets a row can hold (the editor's sets picker has the same limit). */
export const MAX_SETS = 99;

/** "3 × " / "3 sets x " in front of a dose: one plain set count, never a range. */
const SET_COUNT_RE = /^(\d{1,3})\s*(?:sets?)?\s*[×x]\s*(\S.*)$/iu;

/** A dose found in a coaching text: a set count and what parseDose() read after it. */
export interface TextDose {
  sets: number;
  dose: Exclude<ParsedDose, { kind: "free" }>;
}

/** The lines of a coaching text's own "Sets × Reps" part (or parts), as plain text. */
const doseLines = (instructions: string | null | undefined): string[] =>
  coachingContent(instructions).sections
    .flatMap((section) => (section.kind === "pair" ? section.parts : section.kind === "labeled" ? [section.part] : []))
    .filter((part) => part.key === "sets_reps")
    .flatMap((part) => part.blocks.flatMap((block) => (block.type === "paragraph" ? block.lines : block.items)))
    .map((line) => inlineToPlain(line.inline).trim())
    .filter(Boolean);

/** What a coaching text says there, word for word: for one that textDose() can't read. Null when it says nothing. */
export const writtenDose = (instructions: string | null | undefined): string | null => doseLines(instructions).join(", ") || null;

/**
 * The dose a coaching text states in its own "Sets × Reps" part, or null when
 * there is none or it cannot be read cleanly ("2-3 × 10", "AMRAP", two doses).
 * Shared by the editor (the dose a new exercise arrives with) and the workout
 * deck (a row that has no sets and no reps of its own).
 */
export function textDose(instructions: string | null | undefined): TextDose | null {
  const lines = doseLines(instructions);
  if (lines.length !== 1) return null;

  const match = SET_COUNT_RE.exec(lines[0]);
  if (!match) return null;
  const sets = Number(match[1]);
  const dose = parseDose(match[2]);
  if (dose.kind === "free" || sets < 1 || sets > MAX_SETS || dose.low < 1 || dose.high < dose.low) return null;
  return { sets, dose };
}
