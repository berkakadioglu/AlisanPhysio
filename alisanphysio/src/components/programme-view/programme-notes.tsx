"use client";

/**
 * Alişan's notes in a khaki box. First visit: in full. Once the client has
 * opened a day (`foldable`, remembered per scope on the device by the view),
 * one line with an ellipsis and "Read more" / "Show less". The full text is
 * the server render, so the notes stay readable if scripts fail.
 */
import { useId, useMemo, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import { richTextExcerpt, richTextToPlain } from "@/lib/rich-text";
import RichText from "@/components/rich-text";

/** Notes this short (one paragraph, one line on a phone) never fold: there would be nothing to read more of. */
const ONE_LINE_CHARS = 40;

export default function ProgrammeNotes({
  notes,
  lang,
  foldable: seen,
}: {
  notes: string | null;
  lang: Lang;
  /** The notes were seen before a day was opened (this visit or an earlier one). */
  foldable: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const line = useMemo(() => richTextExcerpt(notes), [notes]);
  const short = useMemo(() => {
    const plain = richTextToPlain(notes);
    return !plain.includes("\n") && plain.length <= ONE_LINE_CHARS;
  }, [notes]);
  const foldable = seen && !short;
  const folded = foldable && !expanded;
  return (
    <section className="mt-5 min-w-0 rounded-2xl bg-brand-tint p-4 sm:p-5" data-twa-notes={folded ? "folded" : "full"}>
      <p className="text-sm font-bold text-brand">{t(lang, "prog.notesFrom")}</p>
      <div id={bodyId} className="mt-1.5 min-w-0">
        {folded ? (
          <p className="truncate text-base leading-relaxed text-foreground">{line}</p>
        ) : (
          <RichText value={notes} size="base" className="text-foreground" />
        )}
      </div>
      {foldable && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {expanded ? t(lang, "view.showLess") : t(lang, "view.readMore")}
        </button>
      )}
    </section>
  );
}
