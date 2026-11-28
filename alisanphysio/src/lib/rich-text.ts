/**
 * Coaching-text formatting: a deliberately small Markdown subset.
 *
 *   **bold**   *italic*   ~~strikethrough~~   "- item" bullet lines,
 *   paragraphs (blank line) and line breaks (single newline).
 *
 * Nothing else — no headings, links, images or HTML. Text is stored as plain
 * Markdown in the existing text columns (programme notes, exercise / template /
 * library instructions) and every surface (editor, client dashboard, PDF)
 * renders from the trees produced here. This module is pure: it never builds
 * HTML strings, so a renderer that maps nodes to React elements (or react-pdf
 * <Text>) escapes everything by construction.
 *
 * Legacy text written before formatting existed improves automatically,
 * without rewriting stored data:
 *   - lines starting with "* " or "• " are bullets too (the marker is kept, so
 *     an edited legacy list serialises back with the marker Alişan typed);
 *   - a known label at the start of a line, followed by a colon — "Goal:",
 *     "Cues / How to Perform:", "Hedef:"…, typed plain or bold ("**Goal:**",
 *     "**Goal**:") — becomes a label: every surface shows it the same way,
 *     bold in the khaki accent, colon included (see LABELS);
 *   - Windows / old-Mac / phone line breaks are normalised to "\n".
 *
 * Two models:
 *   - RichLine[]  — lossless, one entry per source line. The editor round-trips
 *                   through it: serializeLines(parseLines(md)) === md for every
 *                   text in the supported subset.
 *   - RichBlock[] — display grouping (paragraphs, lists, labels) for renderers.
 */

export type InlineMark = "bold" | "italic" | "strike";

export type InlineNode =
  | { type: "text"; text: string }
  | { type: InlineMark; children: InlineNode[] };

export type ListMarker = "-" | "*" | "•";

export type RichLine =
  | { kind: "blank" }
  | { kind: "text"; inline: InlineNode[] }
  | { kind: "item"; marker: ListMarker; inline: InlineNode[] };

/** What a label is about, whatever language or spelling it was typed in. */
export type LabelKey =
  | "goal"
  | "cues"
  | "tempo"
  | "sets_reps"
  | "reminder"
  | "important"
  | "note"
  | "frequency";

/** A rendered line: an optional label ("Goal:") and its inline content. */
export interface DisplayLine {
  /** The label as shown: the words as typed (spaces collapsed) + ":". */
  label: string | null;
  labelKey: LabelKey | null;
  inline: InlineNode[];
}

export type RichBlock =
  | { type: "paragraph"; lines: DisplayLine[] }
  | { type: "list"; items: DisplayLine[] };

const DELIMITER: Record<InlineMark, string> = { bold: "**", italic: "*", strike: "~~" };

/** Characters a backslash can escape. Any other backslash is literal. */
const ESCAPABLE = new Set(["\\", "*", "~", "-", "•"]);

/** "- item", "* item", "• item" (leading indentation tolerated, then dropped). */
const ITEM_RE = /^[ \t]*([-*•])[ \t]+(.*)$/;
/**
 * A text line that would be read back as a list item unless escaped. "*" is
 * included: escapeText leaves a "*" with whitespace on both sides unescaped
 * ("3 * 5"), and leading indentation counts as whitespace (" * a").
 */
const ITEM_LOOKALIKE_RE = /^([ \t]*)([-*•])([ \t])/;

/**
 * The known labels, EN + TR. A line is a label line when it starts with one of
 * these followed by ":" — matched case-insensitively (Turkish İ/ı included),
 * with "×" and "x" alike and any spacing (see foldLabel). The plurals the
 * first version recognised (Goals, Notes, Hedefler, Notlar) stay labels.
 */
export const LABELS: Readonly<Record<LabelKey, readonly string[]>> = {
  goal: ["Goal", "Goals", "Aim", "Hedef", "Hedefler", "Amaç"],
  cues: [
    "Cues", "Cue", "Cues / How to Perform", "How to", "How to perform", "Instructions",
    "İpucu", "İpuçları", "Nasıl yapılır", "Talimat",
  ],
  tempo: ["Tempo"],
  sets_reps: ["Sets × Reps", "Sets x Reps", "Set × Tekrar"],
  reminder: ["Easy reminder", "Reminder", "Hatırlatma"],
  important: ["Important", "Önemli"],
  note: ["Note", "Notes", "Not", "Notlar"],
  frequency: ["Frequency", "Sıklık"],
};

/** The longest label phrase looked at (characters before the colon). */
const LABEL_MAX = 48;

/** Comparison form of a label phrase: lower case (Turkish dots dropped), "×" = "x", spacing collapsed. */
function foldLabel(s: string): string {
  return s
    .normalize("NFC")
    .toLowerCase()
    .replace(/\u0307/g, "") // "İ".toLowerCase() is "i" + a combining dot
    .replace(/ı/g, "i")
    .replace(/×/g, " x ")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
}

const LABEL_KEYS: ReadonlyMap<string, LabelKey> = new Map(
  (Object.entries(LABELS) as [LabelKey, readonly string[]][]).flatMap(([key, words]) =>
    words.map((word) => [foldLabel(word), key] as const),
  ),
);

/** The key of a label phrase ("Sets  X reps" → "sets_reps"), or null. */
export function labelKeyOf(phrase: string): LabelKey | null {
  if (phrase.length > LABEL_MAX || phrase.includes(":")) return null;
  return LABEL_KEYS.get(foldLabel(phrase)) ?? null;
}

// ---------------------------------------------------------------------------
// Line breaks
// ---------------------------------------------------------------------------

/** CRLF / CR / NEL / Unicode line + paragraph separators → "\n". */
export function normalizeLineBreaks(src: string | null | undefined): string {
  return (src ?? "").replace(/\r\n?|[\x85\p{Zl}\p{Zp}]/gu, "\n");
}

// ---------------------------------------------------------------------------
// Inline parsing — a compact version of CommonMark's delimiter algorithm
// (flanking rules + "rule of 3"), so stray asterisks in legacy text such as
// "3 * 5" stay literal, while "**bold**", "*italic*", "***both***" and
// intraword "foo**bar**baz" work as people expect.
// ---------------------------------------------------------------------------

interface TextTok {
  t: "text";
  s: string;
}
interface DelimTok {
  t: "delim";
  ch: "*" | "~";
  /** Characters still unmatched (they print literally). */
  n: number;
  /** Original run length (rule of 3). */
  orig: number;
  open: boolean;
  close: boolean;
  /** Marks this run opens, outermost first (consumed from its right end). */
  opens: InlineMark[];
  /** Marks this run closes, innermost first (consumed from its left end). */
  closes: InlineMark[];
}
type Tok = TextTok | DelimTok;

const isSpace = (c: string | undefined) => c === undefined || /\s/u.test(c);
const isPunct = (c: string | undefined) => c !== undefined && /[\p{P}\p{S}]/u.test(c);

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let text = "";
  const flush = () => {
    if (text) toks.push({ t: "text", s: text });
    text = "";
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\" && i + 1 < src.length && ESCAPABLE.has(src[i + 1])) {
      text += src[i + 1];
      i += 2;
      continue;
    }
    if (c === "*" || c === "~") {
      let j = i;
      while (j < src.length && src[j] === c) j++;
      const n = j - i;
      // Strikethrough is exactly "~~"; a single "~" (or "~~~") is just text.
      if (c === "~" && n !== 2) {
        text += src.slice(i, j);
        i = j;
        continue;
      }
      const prev = i > 0 ? src[i - 1] : undefined;
      const next = j < src.length ? src[j] : undefined;
      // CommonMark's flanking rules, relaxed for "**" and "~~": this module is
      // the only reader of the format, and the strict rule made bold that ends
      // in punctuation glued to the next word ("**Goal:**Improve",
      // "**3–5 sn.**Sonra") impossible to write, so the editor silently dropped
      // it. A run of two or more only needs a non-space on the inner side.
      // A single "*" keeps the strict rule ("2*(3+4)*5" stays literal).
      const relaxed = n >= 2;
      const left = !isSpace(next) && (relaxed || !isPunct(next) || isSpace(prev) || isPunct(prev));
      const right = !isSpace(prev) && (relaxed || !isPunct(prev) || isSpace(next) || isPunct(next));
      flush();
      toks.push({ t: "delim", ch: c, n, orig: n, open: left, close: right, opens: [], closes: [] });
      i = j;
      continue;
    }
    text += c;
    i++;
  }
  flush();
  return toks;
}

function matchDelimiters(toks: Tok[]): void {
  for (let ci = 0; ci < toks.length; ci++) {
    const closer = toks[ci];
    if (closer.t !== "delim" || !closer.close) continue;
    while (closer.n > 0) {
      let found = -1;
      for (let oi = ci - 1; oi >= 0; oi--) {
        const op = toks[oi];
        if (op.t !== "delim" || op.ch !== closer.ch || !op.open || op.n === 0) continue;
        if (
          op.ch === "*" &&
          (op.close || closer.open) &&
          (op.orig + closer.orig) % 3 === 0 &&
          !(op.orig % 3 === 0 && closer.orig % 3 === 0)
        )
          continue;
        found = oi;
        break;
      }
      if (found < 0) break;
      const op = toks[found] as DelimTok;
      if (closer.ch === "~" && (op.n < 2 || closer.n < 2)) break;
      const use = closer.ch === "~" ? 2 : op.n >= 2 && closer.n >= 2 ? 2 : 1;
      const mark: InlineMark = closer.ch === "~" ? "strike" : use === 2 ? "bold" : "italic";
      op.n -= use;
      closer.n -= use;
      op.opens.unshift(mark);
      closer.closes.push(mark);
      // Delimiters strictly between a matched pair can no longer match.
      for (let k = found + 1; k < ci; k++) {
        const between = toks[k];
        if (between.t === "delim") {
          between.open = false;
          between.close = false;
        }
      }
    }
  }
}

function pushText(target: InlineNode[], s: string): void {
  if (!s) return;
  const last = target[target.length - 1];
  if (last && last.type === "text") last.text += s;
  else target.push({ type: "text", text: s });
}

/** Parse one line of inline Markdown into a tree. Never throws. */
export function parseInline(src: string): InlineNode[] {
  const toks = tokenize(src);
  matchDelimiters(toks);
  const root: InlineNode[] = [];
  const stack: InlineNode[][] = [root];
  for (const tok of toks) {
    const cur = stack[stack.length - 1];
    if (tok.t === "text") {
      pushText(cur, tok.s);
      continue;
    }
    for (let k = 0; k < tok.closes.length; k++) if (stack.length > 1) stack.pop();
    pushText(stack[stack.length - 1], tok.ch.repeat(tok.n));
    for (const mark of tok.opens) {
      const parent = stack[stack.length - 1];
      const el: InlineNode = { type: mark, children: [] };
      parent.push(el);
      stack.push(el.children);
    }
  }
  return root;
}

// ---------------------------------------------------------------------------
// Inline normalisation + serialisation
// ---------------------------------------------------------------------------

/** Plain text of an inline tree. */
export function inlineToPlain(nodes: InlineNode[]): string {
  let out = "";
  for (const n of nodes) out += n.type === "text" ? n.text : inlineToPlain(n.children);
  return out;
}

function cloneInline(nodes: InlineNode[]): InlineNode[] {
  return nodes.map((n) =>
    n.type === "text" ? { type: "text", text: n.text } : { type: n.type, children: cloneInline(n.children) },
  );
}

/** Strip leading whitespace out of a subtree; returns the stripped text. */
function takeLeadingSpace(nodes: InlineNode[]): string {
  let taken = "";
  while (nodes.length > 0) {
    const first = nodes[0];
    if (first.type === "text") {
      const m = /^\s+/u.exec(first.text);
      if (!m) return taken;
      taken += m[0];
      first.text = first.text.slice(m[0].length);
      if (first.text) return taken;
      nodes.shift();
    } else {
      taken += takeLeadingSpace(first.children);
      if (first.children.length > 0) return taken;
      nodes.shift();
    }
  }
  return taken;
}

function takeTrailingSpace(nodes: InlineNode[]): string {
  let taken = "";
  while (nodes.length > 0) {
    const last = nodes[nodes.length - 1];
    if (last.type === "text") {
      const m = /\s+$/u.exec(last.text);
      if (!m) return taken;
      taken = m[0] + taken;
      last.text = last.text.slice(0, -m[0].length);
      if (last.text) return taken;
      nodes.pop();
    } else {
      taken = takeTrailingSpace(last.children) + taken;
      if (last.children.length > 0) return taken;
      nodes.pop();
    }
  }
  return taken;
}

/**
 * Canonical inline tree: adjacent text merged, empty marks dropped,
 * whitespace moved outside marks ("**bold **" → "**bold** "), adjacent
 * siblings with the same mark merged. Idempotent; parser output is already
 * canonical for everything people actually type.
 */
export function normalizeInline(nodes: InlineNode[]): InlineNode[] {
  const out: InlineNode[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      pushText(out, node.text);
      continue;
    }
    const children = normalizeInline(node.children);
    const lead = takeLeadingSpace(children);
    const trail = takeTrailingSpace(children);
    pushText(out, lead);
    if (children.length > 0) {
      const prev = out[out.length - 1];
      if (prev && prev.type === node.type) {
        prev.children = normalizeInline([...prev.children, ...children]);
      } else {
        out.push({ type: node.type, children });
      }
    }
    pushText(out, trail);
  }
  return out.filter((n) => n.type !== "text" || n.text !== "");
}

function sameInline(a: InlineNode[], b: InlineNode[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.type !== y.type) return false;
    if (x.type === "text") {
      if ((y as { text: string }).text !== x.text) return false;
    } else if (!sameInline(x.children, (y as { children: InlineNode[] }).children)) return false;
  }
  return true;
}

type EscapeLevel = "minimal" | "full";

/**
 * Escape text for Markdown. "minimal" leaves characters that can never act as
 * markup ("3 * 5", "~5 min", "~~~") untouched so legacy text keeps its look;
 * serializeInline verifies the result and falls back to "full" when needed.
 */
function escapeText(s: string, level: EscapeLevel): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const next = s[i + 1];
    const prev = s[i - 1];
    if (c === "\\") {
      // A backslash only needs escaping when it could escape what follows.
      out += level === "full" || next === undefined || ESCAPABLE.has(next) ? "\\\\" : "\\";
    } else if (c === "*") {
      const inert = level === "minimal" && prev !== undefined && next !== undefined && /\s/u.test(prev) && /\s/u.test(next);
      out += inert ? "*" : "\\*";
    } else if (c === "~") {
      let end = i;
      while (s[end] === "~") end++;
      const run = end - i;
      // Only "~~" is markup; a different run next to a strike mark could merge
      // with its delimiter, which the round-trip check catches.
      const literal = level === "minimal" && run !== 2;
      out += (literal ? "~" : "\\~").repeat(run);
      i = end - 1;
    } else {
      out += c;
    }
  }
  return out;
}

function writeInline(nodes: InlineNode[], level: EscapeLevel): string {
  let out = "";
  for (const n of nodes) {
    if (n.type === "text") out += escapeText(n.text, level);
    else out += DELIMITER[n.type] + writeInline(n.children, level) + DELIMITER[n.type];
  }
  return out;
}

/** Every way of removing exactly one mark from the tree (DFS order). */
function* withOneMarkRemoved(nodes: InlineNode[]): Generator<InlineNode[]> {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.type === "text") continue;
    yield normalizeInline([...cloneInline(nodes.slice(0, i)), ...cloneInline(n.children), ...cloneInline(nodes.slice(i + 1))]);
    for (const inner of withOneMarkRemoved(n.children)) {
      yield normalizeInline([
        ...cloneInline(nodes.slice(0, i)),
        { type: n.type, children: inner },
        ...cloneInline(nodes.slice(i + 1)),
      ]);
    }
  }
}

function tryWrite(nodes: InlineNode[]): string | null {
  for (const level of ["minimal", "full"] as const) {
    const s = writeInline(nodes, level);
    if (sameInline(normalizeInline(parseInline(s)), nodes)) return s;
  }
  return null;
}

/**
 * Inline tree → Markdown. The result always parses back to the same
 * (normalised) tree: escaping is minimal when that is unambiguous and full
 * otherwise; in the rare case a mark cannot be expressed at all (e.g. italic
 * text that ends in punctuation glued to a word), that one mark is dropped
 * and the text is kept.
 */
export function serializeInline(nodes: InlineNode[]): string {
  let candidate = normalizeInline(cloneInline(nodes));
  for (let guard = 0; guard < 64; guard++) {
    const direct = tryWrite(candidate);
    if (direct !== null) return direct;
    let next: InlineNode[] | null = null;
    for (const option of withOneMarkRemoved(candidate)) {
      if (tryWrite(option) !== null) {
        next = option;
        break;
      }
    }
    // Nothing single-step works: drop the first mark and keep going.
    candidate = next ?? withOneMarkRemoved(candidate).next().value ?? [{ type: "text", text: inlineToPlain(candidate) }];
  }
  return escapeText(inlineToPlain(candidate), "full");
}

// ---------------------------------------------------------------------------
// Lines (lossless editor model)
// ---------------------------------------------------------------------------

/** Markdown → one RichLine per source line. */
export function parseLines(src: string | null | undefined): RichLine[] {
  const text = normalizeLineBreaks(src);
  if (text === "") return [];
  return text.split("\n").map((line): RichLine => {
    if (line === "") return { kind: "blank" };
    const item = ITEM_RE.exec(line);
    if (item) return { kind: "item", marker: item[1] as ListMarker, inline: parseInline(item[2]) };
    return { kind: "text", inline: parseInline(line) };
  });
}

/** RichLine[] → Markdown. Inverse of parseLines for the supported subset. */
export function serializeLines(lines: RichLine[]): string {
  return lines
    .map((line) => {
      if (line.kind === "blank") return "";
      const body = serializeInline(line.inline);
      if (line.kind === "item") return `${line.marker} ${body}`;
      // A text line must not be read back as a bullet ("- not a list").
      return body.replace(ITEM_LOOKALIKE_RE, "$1\\$2$3");
    })
    .join("\n");
}

/** Canonical Markdown for any input (normalised line breaks + inline). */
export function normalizeRichText(src: string | null | undefined): string {
  return serializeLines(parseLines(src));
}

// ---------------------------------------------------------------------------
// Display model
// ---------------------------------------------------------------------------

/**
 * Where a line-start label sits in a line's inline nodes (the editor needs the
 * exact spelling; renderers only need the label text and the rest).
 *   - "plain": "Goal: Improve" — label and colon in the first text node;
 *   - "bold": "**Goal:** Improve" — the bold holds the label and its colon;
 *   - "boldColonOutside": "**Goal**: Improve" — the colon follows the bold.
 */
export interface LabelMatch {
  key: LabelKey;
  /** As shown everywhere: the phrase as typed, spaces collapsed, plus ":". */
  text: string;
  form: "plain" | "bold" | "boldColonOutside";
  /** Indentation before the label (a text node of its own when bold). */
  lead: string;
  /** The phrase as typed, without the colon (and the space before it). */
  word: string;
  /** The colon as typed, with any space before it (" :", ":"). */
  colon: string;
  /** Text right after the colon in the same text node (may be ""). */
  after: string;
  /** The line's remaining inline nodes after that. */
  tail: InlineNode[];
}

const PLAIN_LABEL_RE = /^([ \t]*)([^:]+?)([ \t]*:)/u;

const collapseLabel = (word: string) => `${word.replace(/\s+/g, " ").trim()}:`;

/** The label a line starts with, if any (text lines only; never throws). */
export function matchLabel(inline: InlineNode[]): LabelMatch | null {
  let i = 0;
  let lead = "";
  const first = inline[0];
  if (first?.type === "text") {
    const m = PLAIN_LABEL_RE.exec(first.text);
    if (m) {
      const key = labelKeyOf(m[2]);
      if (!key) return null;
      return {
        key,
        text: collapseLabel(m[2]),
        form: "plain",
        lead: m[1],
        word: m[2],
        colon: m[3],
        after: first.text.slice(m[0].length),
        tail: inline.slice(1),
      };
    }
    // Indentation before a bold label ("  **Goal:** x").
    if (!/^[ \t]+$/.test(first.text)) return null;
    lead = first.text;
    i = 1;
  }
  const bold = inline[i];
  if (!bold || bold.type !== "bold" || !bold.children.every((c) => c.type === "text")) return null;
  const inner = inlineToPlain(bold.children);
  const next = inline[i + 1];
  const inside = /^([^:]+?)([ \t]*:)$/u.exec(inner);
  if (inside) {
    const key = labelKeyOf(inside[1]);
    if (!key) return null;
    return {
      key,
      text: collapseLabel(inside[1]),
      form: "bold",
      lead,
      word: inside[1],
      colon: inside[2],
      after: next?.type === "text" ? next.text : "",
      tail: inline.slice(next?.type === "text" ? i + 2 : i + 1),
    };
  }
  const colon = next?.type === "text" ? /^[ \t]*:/.exec(next.text) : null;
  if (!colon || next?.type !== "text" || inner.includes(":")) return null;
  const key = labelKeyOf(inner);
  if (!key) return null;
  return {
    key,
    text: collapseLabel(inner),
    form: "boldColonOutside",
    lead,
    word: inner,
    colon: colon[0],
    after: next.text.slice(colon[0].length),
    tail: inline.slice(i + 2),
  };
}

/** Inline nodes with leading whitespace removed (it may sit inside a mark). */
function trimStartInline(nodes: InlineNode[]): InlineNode[] {
  const out = cloneInline(nodes);
  takeLeadingSpace(out);
  return out.filter((n) => n.type !== "text" || n.text !== "");
}

/** A line split into its label ("Goal:") and the rest; no label → the line as is. */
export function detectLabel(inline: InlineNode[]): DisplayLine {
  const m = matchLabel(inline);
  if (!m) return { label: null, labelKey: null, inline };
  const rest: InlineNode[] = m.after ? [{ type: "text", text: m.after }, ...m.tail] : m.tail;
  return { label: m.text, labelKey: m.key, inline: trimStartInline(rest) };
}

/** A line holding only a list marker: an empty bullet as a save stored it
 *  ("- a\n- " trimmed to "- a\n-"). It shows nothing, like an empty bullet. */
const LONE_MARKER_RE = /^[ \t]*[-*•][ \t]*$/;

/**
 * Markdown → display blocks: consecutive text lines form a paragraph (joined
 * by line breaks), consecutive bullet lines form a list, blank or
 * whitespace-only lines separate blocks. Labels are detected on text lines.
 * Empty bullets (and lone markers) show nothing, on every surface.
 */
export function parseRichText(src: string | null | undefined): RichBlock[] {
  const blocks: RichBlock[] = [];
  let current: RichBlock | null = null;
  for (const line of parseLines(src)) {
    if (line.kind === "item" && inlineToPlain(line.inline).trim() === "") continue;
    if (line.kind === "text" && LONE_MARKER_RE.test(inlineToPlain(line.inline))) continue;
    if (line.kind === "blank" || (line.kind === "text" && inlineToPlain(line.inline).trim() === "")) {
      current = null;
      continue;
    }
    if (line.kind === "item") {
      if (current?.type !== "list") {
        current = { type: "list", items: [] };
        blocks.push(current);
      }
      current.items.push({ label: null, labelKey: null, inline: line.inline });
      continue;
    }
    if (current?.type !== "paragraph") {
      current = { type: "paragraph", lines: [] };
      blocks.push(current);
    }
    current.lines.push(detectLabel(line.inline));
  }
  return blocks;
}

/** True when the text has nothing visible to render. */
export function isRichTextEmpty(src: string | null | undefined): boolean {
  return parseRichText(src).length === 0;
}

function displayLineToPlain(line: DisplayLine): string {
  const text = inlineToPlain(line.inline).trim();
  return line.label ? (text ? `${line.label} ${text}` : line.label) : text;
}

/**
 * Plain text without Markdown markers: paragraphs separated by a blank line,
 * line breaks kept, bullets as "• item". Labels keep their colon ("Goal: …").
 */
export function richTextToPlain(src: string | null | undefined): string {
  return parseRichText(src)
    .map((block) =>
      block.type === "paragraph"
        ? block.lines.map(displayLineToPlain).join("\n")
        : block.items.map((item) => `• ${displayLineToPlain(item)}`).join("\n"),
    )
    .join("\n\n");
}

/** One-line plain excerpt (whitespace collapsed), optionally length-capped. */
export function richTextExcerpt(src: string | null | undefined, maxLength = 0): string {
  const flat = richTextToPlain(src).replace(/\s+/gu, " ").trim();
  if (maxLength <= 0 || flat.length <= maxLength) return flat;
  return `${flat.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}
