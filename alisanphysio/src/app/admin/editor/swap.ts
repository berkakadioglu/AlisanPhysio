import { isRichTextEmpty, parseLines, serializeLines } from "@/lib/rich-text";
import { cleanEditorLines } from "@/lib/rich-text-dom";
import { parseYouTubeId } from "@/lib/youtube";

/**
 * What happens to a row's cues and video when Alişan picks a different library
 * exercise in it (Cat-Cow → Thoracic Rotation). Pure, so the Node tests and
 * the editor share one rule:
 *   - cues that are still the old entry's default (or empty) become the new
 *     entry's default; cues he edited stay, and the row offers a choice;
 *   - a video override that is the old entry's own video is cleared; any other
 *     override stays, and the row offers a choice.
 */

export interface SwapRow {
  instructions: string | null;
  media_url: string | null;
  library_id: string | null;
}

export interface SwapEntry {
  id: string;
  name: string;
  default_instructions: string | null;
  youtube_url: string | null;
}

/** The inline "keep mine / use the new one" choice the row shows. */
export interface SwapChoice {
  /** The new exercise's name ("Use Thoracic Rotation's text"). */
  name: string;
  /** The new exercise's default cues to offer instead of the edited ones (null: no text choice). */
  text: string | null;
  /** The row keeps its own video; offer the library's instead. */
  video: boolean;
}

export interface SwapResult {
  /** Changes made right away (only the keys that change). */
  patch: { instructions?: string; media_url?: null };
  choice: SwapChoice | null;
}

/** Cues as the editor would store them: line endings, trailing blank lines and empty bullets don't count. */
const canonicalCues = (s: string | null | undefined) => serializeLines(cleanEditorLines(parseLines(s)));

function sameVideo(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = (a ?? "").trim();
  const y = (b ?? "").trim();
  if (!x || !y) return false;
  const idX = parseYouTubeId(x);
  return idX !== null ? idX === parseYouTubeId(y) : x === y;
}

export function swapExercise(row: SwapRow, previous: SwapEntry | undefined, next: SwapEntry): SwapResult {
  const patch: SwapResult["patch"] = {};
  if (previous && previous.id === next.id) return { patch, choice: null };

  let text: string | null = null;
  const nextCues = next.default_instructions ?? "";
  if (isRichTextEmpty(row.instructions)) {
    if (!isRichTextEmpty(nextCues)) patch.instructions = nextCues;
  } else if (previous && canonicalCues(row.instructions) === canonicalCues(previous.default_instructions)) {
    patch.instructions = nextCues;
  } else if (!isRichTextEmpty(nextCues) && canonicalCues(row.instructions) !== canonicalCues(nextCues)) {
    text = nextCues;
  }

  let video = false;
  if ((row.media_url ?? "").trim() !== "") {
    if (previous && sameVideo(row.media_url, previous.youtube_url)) patch.media_url = null;
    else if (!sameVideo(row.media_url, next.youtube_url)) video = true;
  }

  return { patch, choice: text !== null || video ? { name: next.name, text, video } : null };
}
