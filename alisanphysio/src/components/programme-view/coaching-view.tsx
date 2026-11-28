/**
 * Coaching text as the programme view shows it (lib/coaching-blocks): Goal in
 * a khaki box, Sets × Reps and Tempo side by side, How to bullets with khaki
 * square markers, Easy reminder / Important in ink-outlined boxes, other text
 * as paragraphs. No hooks: works in server and client components.
 */
import type { ReactNode } from "react";
import { t, type Lang } from "@/lib/i18n";
import type { CoachingContent, CoachingPart } from "@/lib/coaching-blocks";
import { RichBlocks } from "@/components/rich-text";

const LABEL = "text-xs font-bold uppercase tracking-[0.12em] text-brand";
const BODY = "text-foreground";
/** How to: square khaki markers instead of round bullets. */
const CUE_LIST = "space-y-2";
const CUE_ITEM =
  "relative pl-5 before:absolute before:left-0.5 before:top-[0.6em] before:h-1.5 before:w-1.5 before:rounded-[2px] before:bg-brand before:content-['']";

function Label({ children }: { children: ReactNode }) {
  return <p className={LABEL}>{children}</p>;
}

function partLabel(part: CoachingPart, lang: Lang): string {
  if (part.key === "goal") return t(lang, "view.label.goal");
  if (part.key === "cues") return t(lang, "view.label.howTo");
  return part.label;
}

function Part({ part, lang }: { part: CoachingPart; lang: Lang }) {
  return (
    <div className="min-w-0 space-y-1">
      <Label>{partLabel(part, lang)}</Label>
      <RichBlocks blocks={part.blocks} size="base" className={BODY} />
    </div>
  );
}

export default function CoachingView({
  content,
  lang,
  cuesLabel = true,
}: {
  content: CoachingContent;
  lang: Lang;
  /** Show the "How to" label over the cues (the workout's "How to do it" disclosure already says it). */
  cuesLabel?: boolean;
}) {
  if (content.sections.length === 0) return null;
  return (
    <div className="space-y-4" data-twa-coaching>
      {content.sections.map((section, index) => {
        switch (section.kind) {
          case "goal":
            return (
              <div key={index} className="min-w-0 space-y-1 rounded-xl bg-brand-tint p-4" data-twa-block="goal">
                <Label>{partLabel(section.part, lang)}</Label>
                <RichBlocks blocks={section.part.blocks} size="base" className={BODY} />
              </div>
            );
          case "pair":
            return (
              <div
                key={index}
                className={`grid gap-4 ${section.parts.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
                data-twa-block="pair"
              >
                {section.parts.map((part) => (
                  <Part key={part.key} part={part} lang={lang} />
                ))}
              </div>
            );
          case "cues":
            return (
              <div key={index} className="min-w-0 space-y-1.5" data-twa-block="cues">
                {cuesLabel && <Label>{partLabel(section.part, lang)}</Label>}
                <RichBlocks
                  blocks={section.part.blocks}
                  size="base"
                  className={BODY}
                  listClassName={CUE_LIST}
                  itemClassName={CUE_ITEM}
                />
              </div>
            );
          case "box":
            return (
              <div
                key={index}
                className="min-w-0 space-y-1 rounded-xl border border-foreground/70 p-4"
                data-twa-block={section.part.key}
              >
                <Label>{partLabel(section.part, lang)}</Label>
                <RichBlocks blocks={section.part.blocks} size="base" className={BODY} />
              </div>
            );
          case "labeled":
            return (
              <div key={index} data-twa-block={section.part.key}>
                <Part part={section.part} lang={lang} />
              </div>
            );
          default:
            return <RichBlocks key={index} blocks={section.blocks} size="base" className={BODY} />;
        }
      })}
    </div>
  );
}
