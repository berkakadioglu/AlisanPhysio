/**
 * Coaching text as BLOCKS for the client-facing programme view and the phone
 * PDF: a Goal box, Sets × Reps and Tempo side by side, "How to" bullets, Easy
 * reminder / Important boxes, other labelled text and plain paragraphs. Built on
 * the one label rule of `@/lib/rich-text` (Prompt 2), plus two reading rules
 * that only apply here (the editor never rewrites the stored text):
 *
 *   - a known label alone on its own line WITHOUT a colon is a label too
 *     (Alişan writes "Cues" on its own line);
 *   - a line that starts with "optional" in any form ("OPTIONAL!!!",
 *     "optionalllll ahhhhhhhh", "- ***OPTIONAL GG!!!!***", TR "opsiyonel")
 *     becomes the `optional` flag (an "Optional" chip) and leaves the text.
 *
 * Pure and dependency-free (server, client and react-pdf all use it).
 */

import {
  detectLabel,
  inlineToPlain,
  labelKeyOf,
  parseLines,
  parseRichText,
  serializeLines,
  type DisplayLine,
  type InlineNode,
  type LabelKey,
  type RichBlock,
  type RichLine,
} from "@/lib/rich-text";

/** One labelled part: the label as typed (no colon) and its body as display blocks. */
export interface CoachingPart {
  key: LabelKey;
  /** The label words as typed, spacing collapsed, without the colon ("Cues / How to Perform"). */
  label: string;
  blocks: RichBlock[];
}

export type CoachingSection =
  /** The khaki Goal box. */
  | { kind: "goal"; part: CoachingPart }
  /** Sets × Reps and Tempo side by side (one or both; Sets × Reps first). */
  | { kind: "pair"; parts: CoachingPart[] }
  /** "How to": bullets (text lines become bullets, long ones split into sentences). */
  | { kind: "cues"; part: CoachingPart }
  /** Easy reminder / Important: outlined boxes. */
  | { kind: "box"; part: CoachingPart }
  /** Any other label (Note, Frequency, a second Tempo…): label + paragraphs. */
  | { kind: "labeled"; part: CoachingPart }
  /** Text without a label, as written. */
  | { kind: "text"; blocks: RichBlock[] };

export interface CoachingContent {
  /** A line said the exercise is optional: show the "Optional" chip. */
  optional: boolean;
  sections: CoachingSection[];
}

// ---------------------------------------------------------------------------
// Optional
// ---------------------------------------------------------------------------

/** "optional" (any number of l's), TR "opsiyonel" / "isteğe bağlı", as a whole word at the line start. */
const OPTIONAL_RE = /^(?:optiona+l+|opsiyonel+|isteğe\s+bağli)(?![\p{L}\p{N}])/iu;
/** What may come before the word: spacing, list markers, brackets, quotes, emphasis. */
const OPTIONAL_LEAD_RE = /^[\s\-–*•·(\[{"'“‘_~]+/u;

/** Turkish capitals and dotless i compared like ASCII i (case-insensitive regexes miss İ). */
const foldTurkishI = (s: string) => s.normalize("NFC").replace(/İ/g, "i").replace(/ı/g, "i");

function optionalMatch(inline: InlineNode[]): { rest: string } | null {
  const plain = foldTurkishI(inlineToPlain(inline)).replace(OPTIONAL_LEAD_RE, "");
  const m = OPTIONAL_RE.exec(plain);
  if (!m) return null;
  return { rest: plain.slice(m[0].length) };
}

/** Whether a line says "optional" (see OPTIONAL_RE). */
export function isOptionalLine(inline: InlineNode[]): boolean {
  return optionalMatch(inline) !== null;
}

/**
 * What is left of an optional line worth keeping: a real sentence after the
 * word ("Optional: add a light band if it feels easy.") stays, capitalised;
 * shouting and noise ("!!!", "GG!!!!", "AHHHHHHHH") do not.
 */
function optionalRemainder(rest: string, original: InlineNode[]): string | null {
  const text = rest.replace(/^[\s:;,.!?)\]}"'’”_*~–-]+/u, "").replace(/[\s*_~]+$/u, "");
  const words = text.match(/\p{L}{2,}/gu) ?? [];
  if (words.length < 3) return null;
  // Take the same characters from the unfolded original, so Turkish letters survive.
  const plain = inlineToPlain(original).normalize("NFC");
  const from = plain.length - rest.length;
  const kept = plain.slice(from).replace(/^[\s:;,.!?)\]}"'’”_*~–-]+/u, "").replace(/[\s*_~]+$/u, "");
  return kept.charAt(0).toLocaleUpperCase() + kept.slice(1);
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** A line that is ONLY a known label, without a colon ("Cues", "**Cues**", "HOW TO"). */
export function bareLabelOf(inline: InlineNode[]): { key: LabelKey; label: string } | null {
  const plain = inlineToPlain(inline).replace(/\s+/g, " ").trim();
  if (!plain || plain.includes(":")) return null;
  const key = labelKeyOf(plain);
  return key ? { key, label: plain } : null;
}

interface LineLabel {
  key: LabelKey;
  label: string;
  rest: InlineNode[];
}

function lineLabel(inline: InlineNode[]): LineLabel | null {
  const found = detectLabel(inline);
  if (found.labelKey && found.label) {
    return { key: found.labelKey, label: found.label.replace(/\s*:$/, ""), rest: found.inline };
  }
  const bare = bareLabelOf(inline);
  return bare ? { ...bare, rest: [] } : null;
}

// ---------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------

/** Lines shorter than this stay one bullet, however many sentences they hold. */
const SENTENCE_SPLIT_MIN = 140;
/** A sentence end: . ! ? … then space, then a capital, a digit, a quote or a bracket. */
const SENTENCE_RE = /(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"“'‘(])/u;

function trimInline(nodes: InlineNode[]): InlineNode[] {
  const out = [...nodes];
  while (out[0]?.type === "text" && out[0].text.trim() === "") out.shift();
  while (out.at(-1)?.type === "text" && (out.at(-1) as { text: string }).text.trim() === "") out.pop();
  const first = out[0];
  if (first?.type === "text") out[0] = { type: "text", text: first.text.trimStart() };
  const last = out.at(-1);
  if (last?.type === "text") out[out.length - 1] = { type: "text", text: last.text.trimEnd() };
  return out;
}

/**
 * A long line split into its sentences (marks kept). Only top-level text is
 * split, so a sentence end inside bold or italic never breaks the mark.
 */
export function splitSentences(inline: InlineNode[]): InlineNode[][] {
  if (inlineToPlain(inline).length < SENTENCE_SPLIT_MIN) return [inline];
  const out: InlineNode[][] = [[]];
  for (const node of inline) {
    if (node.type !== "text") {
      out[out.length - 1].push(node);
      continue;
    }
    node.text.split(SENTENCE_RE).forEach((piece, index) => {
      if (index > 0) out.push([]);
      if (piece) out[out.length - 1].push({ type: "text", text: piece });
    });
  }
  return out.map(trimInline).filter((nodes) => inlineToPlain(nodes).trim() !== "");
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

/** Short-value labels end at a blank line; the text after it stands on its own. */
const ENDS_AT_BLANK: ReadonlySet<LabelKey> = new Set<LabelKey>(["goal", "sets_reps", "tempo"]);

interface Group {
  key: LabelKey | null;
  label: string;
  lines: RichLine[];
}

const display = (inline: InlineNode[]): DisplayLine => ({ label: null, labelKey: null, inline });
const LONE_MARKER_RE = /^[ \t]*[-*•][ \t]*$/;

/** Whole line bold ("**1. Neural Mobility**"): a sub-heading inside How to. */
function isWholeBold(inline: InlineNode[]): boolean {
  const nodes = trimInline(inline);
  return nodes.length === 1 && nodes[0].type === "bold" && inlineToPlain(nodes).trim() !== "";
}

/** How to: every text line a bullet (long ones split into sentences), bold lines as sub-headings. */
function cueBlocks(lines: RichLine[]): RichBlock[] {
  const out: RichBlock[] = [];
  let list: { type: "list"; items: DisplayLine[] } | null = null;
  for (const line of lines) {
    if (line.kind === "blank") continue;
    const plain = inlineToPlain(line.inline);
    if (plain.trim() === "" || LONE_MARKER_RE.test(plain)) continue;
    if (line.kind === "text" && isWholeBold(line.inline)) {
      list = null;
      out.push({ type: "paragraph", lines: [display(trimInline(line.inline))] });
      continue;
    }
    for (const sentence of splitSentences(trimInline(line.inline))) {
      if (!list) {
        list = { type: "list", items: [] };
        out.push(list);
      }
      list.items.push(display(sentence));
    }
  }
  return out;
}

/** The groups' body lines as the usual display blocks (paragraphs, lists). */
const textBlocks = (lines: RichLine[]): RichBlock[] => parseRichText(serializeLines(lines));

/** The text's lines with every "optional" line taken out (a real sentence after the word stays). */
function linesWithoutOptional(src: string | null | undefined): { optional: boolean; lines: RichLine[] } {
  let optional = false;
  const lines: RichLine[] = [];
  for (const line of parseLines(src)) {
    if (line.kind !== "blank") {
      const match = optionalMatch(line.inline);
      if (match) {
        optional = true;
        const kept = optionalRemainder(match.rest, line.inline);
        if (kept) lines.push({ kind: "text", inline: [{ type: "text", text: kept }] });
        continue;
      }
    }
    lines.push(line);
  }
  return { optional, lines };
}

/**
 * The same Optional rule for surfaces that keep their own text rendering (the
 * A4 PDF): the flag, and the Markdown without the optional line(s).
 */
export function withoutOptional(src: string | null | undefined): { optional: boolean; text: string } {
  const { optional, lines } = linesWithoutOptional(src);
  return { optional, text: optional ? serializeLines(lines) : (src ?? "") };
}

/**
 * Coaching text → the blocks the programme view and the phone PDF render.
 * Never throws; empty or whitespace-only text gives no sections.
 */
export function coachingContent(src: string | null | undefined): CoachingContent {
  const { optional, lines } = linesWithoutOptional(src);

  const groups: Group[] = [];
  let current: Group | null = null;
  for (const line of lines) {
    if (line.kind === "text") {
      const head = lineLabel(line.inline);
      if (head) {
        current = { key: head.key, label: head.label, lines: head.rest.length ? [{ kind: "text", inline: head.rest }] : [] };
        groups.push(current);
        continue;
      }
    }
    if (line.kind === "blank") {
      if (current?.key && ENDS_AT_BLANK.has(current.key)) current = null;
      else current?.lines.push(line);
      continue;
    }
    if (!current) {
      current = { key: null, label: "", lines: [] };
      groups.push(current);
    }
    current.lines.push(line);
  }

  const sections: CoachingSection[] = [];
  let pair: { kind: "pair"; parts: CoachingPart[] } | null = null;
  for (const group of groups) {
    if (group.key === null) {
      const blocks = textBlocks(group.lines);
      if (blocks.length) sections.push({ kind: "text", blocks });
      continue;
    }
    const blocks = group.key === "cues" ? cueBlocks(group.lines) : textBlocks(group.lines);
    if (blocks.length === 0) continue;
    const part: CoachingPart = { key: group.key, label: group.label, blocks };
    switch (group.key) {
      case "goal":
        sections.push({ kind: "goal", part });
        break;
      case "sets_reps":
      case "tempo":
        if (!pair) {
          pair = { kind: "pair", parts: [part] };
          sections.push(pair);
        } else if (!pair.parts.some((p) => p.key === part.key)) {
          pair.parts.push(part);
          pair.parts.sort((a, b) => (a.key === "sets_reps" ? -1 : b.key === "sets_reps" ? 1 : 0));
        } else {
          sections.push({ kind: "labeled", part });
        }
        break;
      case "cues":
        sections.push({ kind: "cues", part });
        break;
      case "reminder":
      case "important":
        sections.push({ kind: "box", part });
        break;
      default:
        sections.push({ kind: "labeled", part });
    }
  }
  return { optional, sections };
}
