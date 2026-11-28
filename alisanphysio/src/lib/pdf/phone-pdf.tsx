import { Fragment, type ReactNode } from "react";
import { Document, Image, Link, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { BRAND_NAME, PDF_AUTHOR } from "@/lib/constants";
import { formatMonth, t, type Lang } from "@/lib/i18n";
import { titleIsMonth } from "@/lib/program-detail";
import { coachingContent, type CoachingPart, type CoachingSection } from "@/lib/coaching-blocks";
import type { DisplayLine, RichBlock } from "@/lib/rich-text";
import { registerPdfFonts } from "./fonts";
import { preparePdfFonts, textWidth } from "./pdf-text";
import { PdfInline, RichBlocks, pdfCleanBlocks, pdfRichBlocks, type RichMetrics, type RichStyles, type Style } from "./rich";
import { PDF_COLORS as C, doseLabel, sanitizeDoc, upper, type PdfExercise, type ProgramDoc } from "./program-pdf";
import { firstNameOf } from "./file-name";
import { OnlineButton } from "./online-button";

/**
 * The PHONE PDF: one narrow page per exercise, read on a phone at the gym
 * (Prompt 4 D2; the final design is the real PDF in mockups-round3).
 *
 *   - Page width 390 pt, height automatic (react-pdf 5.2 layout): a page is
 *     exactly as tall as its content, so an exercise is never split.
 *   - Cover: wordmark, month, "for <first name>", an "Open the online
 *     version" button (only while the link is switched on; the link itself is
 *     never printed) and a tappable contents list (notes + days), no counts
 *     and no page numbers.
 *   - Notes page, then every exercise on its own page: "← Contents" + the day,
 *     a full-width 16:9 video tile (khaki play badge, "YouTube ↗"), number +
 *     name, dose chip (+ Optional), Goal box, Sets × Reps | Tempo, How to
 *     bullets with khaki squares, Easy reminder / Important boxes, then
 *     "‹ Back" and "Next: … ›" links.
 *   - Footer: brand + page number (no total). Numbers are known up front, so
 *     no dynamic <Text render> (and no lineHeight trap) is needed.
 * The reference PDF was printed by Chrome at 390 CSS px (292.5 pt); this one
 * is 390 pt with the same proportions, which a phone viewer scales to width.
 */

const PAGE_W = 390;
const PAD_X = 22;
const CONTENT_W = PAGE_W - 2 * PAD_X;
/** The cover is at least an iPhone screen tall, so its signature sits at the bottom. */
const COVER_MIN_H = 844;
const TILE_H = Math.round((CONTENT_W * 9) / 16);
const BODY_SIZE = 14;
const BODY_LH = 1.45;
const DOSE_MAX = 13;
const DOSE_MIN = 10;
/** The cover band is the lighter khaki (as in the reference). */
const BAND = "#8A8660";

const BODY: RichMetrics = { fontSize: BODY_SIZE, lineHeight: BODY_LH, blockGap: 8, itemGap: 6 };
const NOTES: RichMetrics = { fontSize: BODY_SIZE, lineHeight: 1.5, blockGap: 9, itemGap: 5 };

const s = StyleSheet.create({
  page: { fontFamily: "Inter", color: C.ink, backgroundColor: "#FFFFFF", paddingTop: 20, paddingBottom: 18, paddingHorizontal: PAD_X },
  // Cover
  coverPage: { fontFamily: "Inter", color: C.ink, backgroundColor: "#FFFFFF", paddingHorizontal: PAD_X, paddingTop: 16, paddingBottom: 18 },
  cover: { minHeight: COVER_MIN_H - 34, flexDirection: "column" },
  band: { height: 8, backgroundColor: BAND, borderRadius: 1 },
  wordmark: { fontFamily: "Archivo", fontWeight: 800, fontSize: 17, color: C.heading, marginTop: 22 },
  eyebrow: { fontSize: 10.5, fontWeight: 700, letterSpacing: 2, color: C.accent, marginTop: 56 },
  coverTitle: { fontFamily: "Archivo", fontWeight: 800, fontSize: 40, lineHeight: 1.05, color: C.heading, marginTop: 8 },
  coverMonth: { fontSize: 15, color: C.muted, marginTop: 8 },
  coverFor: { fontSize: 17, color: C.muted, marginTop: 12 },
  toc: { marginTop: 30, borderTopWidth: 1, borderTopColor: C.border, borderTopStyle: "solid" },
  tocRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    borderBottomStyle: "solid",
    textDecoration: "none",
  },
  tocText: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontSize: 16, fontWeight: 600, color: C.heading, lineHeight: 1.3 },
  tocArrow: { fontSize: 16, color: C.accent, marginLeft: 12 },
  coverSpacer: { flexGrow: 1, minHeight: 40 },
  signature: { fontSize: 11, color: C.muted },
  // Shared page chrome
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  topLink: { fontSize: 11, fontWeight: 700, color: C.accent, textDecoration: "none" },
  topDay: { fontSize: 11, fontWeight: 700, color: C.muted, textAlign: "right", flexShrink: 1, marginLeft: 16, maxWidth: 240 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 40 },
  footerText: { fontSize: 8, color: C.subtle },
  // Notes
  notesLabel: { fontSize: 12.5, fontWeight: 700, letterSpacing: 2, color: C.accent, marginBottom: 12 },
  notesBox: { backgroundColor: C.tint, borderRadius: 12, padding: 16 },
  notesBody: { fontSize: NOTES.fontSize, lineHeight: NOTES.lineHeight, color: C.ink },
  // Exercise
  dayTitle: { fontFamily: "Archivo", fontWeight: 800, fontSize: 26, lineHeight: 1.1, color: C.heading },
  dayRule: { height: 3, backgroundColor: C.heading, marginTop: 8, marginBottom: 14 },
  tile: { width: CONTENT_W, height: TILE_H, borderRadius: 12, overflow: "hidden", backgroundColor: C.videoTile, position: "relative" },
  tileImg: { width: CONTENT_W, height: TILE_H, objectFit: "cover" },
  playLayer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.playBadge, alignItems: "center", justifyContent: "center" },
  ytTag: { position: "absolute", right: 8, bottom: 8, backgroundColor: "#111111", borderRadius: 5, paddingHorizontal: 6, paddingTop: 3, paddingBottom: 2.5, opacity: 0.85 },
  ytText: { fontSize: 9.5, fontWeight: 700, color: "#FFFFFF" },
  nameRow: { flexDirection: "row", alignItems: "flex-start", marginTop: 12 },
  number: { fontSize: 11, color: C.muted, marginRight: 6, marginTop: 4.5 },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontFamily: "Archivo", fontWeight: 800, fontSize: 17, lineHeight: 1.2, color: C.heading },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 8 },
  dose: { backgroundColor: C.tint, borderRadius: 8, paddingHorizontal: 9, paddingTop: 5, paddingBottom: 4.5, marginRight: 6, marginBottom: 2 },
  doseText: { fontWeight: 700, color: C.accent },
  optional: {
    borderWidth: 1,
    borderColor: C.heading,
    borderStyle: "solid",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingTop: 4.5,
    paddingBottom: 4,
    marginBottom: 2,
  },
  optionalText: { fontSize: 10, fontWeight: 700, letterSpacing: 1, color: C.heading },
  section: { marginTop: 14 },
  label: { fontSize: 9.5, fontWeight: 700, letterSpacing: 1.4, color: C.accent, marginBottom: 4 },
  goal: { backgroundColor: C.tint, borderRadius: 12, padding: 13, marginTop: 14 },
  boxed: { borderWidth: 1, borderColor: C.heading, borderStyle: "solid", borderRadius: 12, padding: 13, marginTop: 14 },
  pair: { flexDirection: "row", marginTop: 14 },
  pairCol: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  pairGap: { width: 16 },
  body: { fontSize: BODY_SIZE, lineHeight: BODY_LH, color: C.ink },
  bodyLabel: { fontWeight: 700, color: C.accent },
  cueRow: { flexDirection: "row", marginTop: 6 },
  cueMark: { width: 6, height: 6, borderRadius: 1.5, backgroundColor: C.playBadge, marginTop: (BODY_SIZE * BODY_LH - 6) / 2, marginRight: 10, flexShrink: 0 },
  cueText: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontSize: BODY_SIZE, lineHeight: BODY_LH, color: C.ink },
  cueHeading: { fontSize: BODY_SIZE, lineHeight: BODY_LH, fontWeight: 700, color: C.heading, marginTop: 10 },
  nav: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 20 },
  navLink: { fontSize: 13, fontWeight: 700, color: C.accent, textDecoration: "none", lineHeight: 1.3 },
  navNext: { fontSize: 13, fontWeight: 700, color: C.accent, textDecoration: "none", lineHeight: 1.3, textAlign: "right", maxWidth: 250, marginLeft: 16 },
});

const BODY_STYLES: RichStyles = { body: s.body, label: s.bodyLabel };
const NOTE_STYLES: RichStyles = { body: s.notesBody, label: s.bodyLabel };

// ---------------------------------------------------------------------------
// Plan: page numbers and anchors are known before anything is drawn.
// ---------------------------------------------------------------------------

export interface PhoneExercisePage {
  dayIndex: number;
  index: number;
  ex: PdfExercise;
  /** "ex-<day>-<index>"; the day's first page is also "day-<day>". */
  anchor: string;
  page: number;
  back: string | null;
  next: { anchor: string; text: string } | null;
}

export interface PhonePlan {
  /** Day titles as printed ("Day 2" for an untitled one). */
  dayTitles: string[];
  hasNotes: boolean;
  notesPage: number | null;
  pages: PhoneExercisePage[];
  /** Total pages: cover + notes + exercises. */
  total: number;
}

export function phonePlan(doc: ProgramDoc, lang: Lang): PhonePlan {
  const dayTitles = doc.days.map((day, i) => day.title?.trim() || t(lang, "prog.day", { n: i + 1 }));
  const hasNotes = pdfRichBlocks(doc.notes).length > 0;
  let page = hasNotes ? 3 : 2;
  const pages: PhoneExercisePage[] = [];
  doc.days.forEach((day, d) => {
    day.exercises.forEach((ex, i) => {
      const last = i === day.exercises.length - 1;
      const nextDay = d + 1 < doc.days.length ? d + 1 : null;
      pages.push({
        dayIndex: d,
        index: i,
        ex,
        anchor: `ex-${d}-${i}`,
        page: page++,
        back: i > 0 ? `ex-${d}-${i - 1}` : null,
        next: !last
          ? { anchor: `ex-${d}-${i + 1}`, text: t(lang, "pdf.phone.next", { name: day.exercises[i + 1].name }) }
          : nextDay !== null
            ? { anchor: `day-${nextDay}`, text: t(lang, "pdf.phone.nextDay", { day: dayTitles[nextDay] }) }
            : null,
      });
    });
  });
  return { dayTitles, hasNotes, notesPage: hasNotes ? 2 : null, pages, total: page - 1 };
}

/** The dose chip on ONE line: the largest size (13 → 10 pt) at which it fits. */
export function doseFontSize(dose: string): number {
  for (let size = DOSE_MAX; size > DOSE_MIN; size -= 0.5) {
    if (textWidth(dose, "Inter", 700, size) + 18 <= CONTENT_W) return size;
  }
  return DOSE_MIN;
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function Footer({ page }: { page: number }) {
  return (
    <View style={s.footer}>
      <Text style={s.footerText}>{BRAND_NAME}</Text>
      <Text style={s.footerText}>{page}</Text>
    </View>
  );
}

function TopLine({ lang, right }: { lang: Lang; right?: string }) {
  return (
    <View style={s.top}>
      <Link src="#contents" style={s.topLink}>
        {`← ${t(lang, "pdf.phone.contents")}`}
      </Link>
      {right ? <Text style={s.topDay}>{right}</Text> : null}
    </View>
  );
}

function VideoTile({ ex, lang }: { ex: PdfExercise; lang: Lang }) {
  if (!ex.videoId) return null;
  return (
    <Link src={`https://www.youtube.com/watch?v=${ex.videoId}`} style={{ textDecoration: "none" }}>
      <View style={s.tile}>
        {/* react-pdf Image: no alt prop exists */}
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        {ex.thumb ? <Image src={ex.thumb} style={s.tileImg} /> : null}
        <View style={s.playLayer}>
          <View style={s.play}>
            <Svg width={16} height={16} viewBox="0 0 24 24">
              <Path d="M8 5v14l11-7z" fill={C.playIcon} />
            </Svg>
          </View>
        </View>
        <View style={s.ytTag}>
          <Text style={s.ytText}>{`${t(lang, "pdf.phone.youtube")} ↗`}</Text>
        </View>
      </View>
    </Link>
  );
}

function Label({ children }: { children: string }) {
  return <Text style={s.label}>{children}</Text>;
}

function partLabel(part: CoachingPart, lang: Lang): string {
  const words = part.key === "goal" ? t(lang, "view.label.goal") : part.key === "cues" ? t(lang, "view.label.howTo") : part.label;
  return upper(words, lang);
}

function Body({ blocks }: { blocks: RichBlock[] }) {
  return <RichBlocks blocks={blocks} s={BODY_STYLES} m={BODY} />;
}

function CueItem({ line }: { line: DisplayLine }) {
  return (
    <View style={s.cueRow} wrap={false}>
      <View style={s.cueMark} />
      <Text style={s.cueText}>
        <PdfInline nodes={line.inline} />
      </Text>
    </View>
  );
}

function Cues({ blocks }: { blocks: RichBlock[] }) {
  return (
    <>
      {blocks.map((block, i) =>
        block.type === "list" ? (
          <Fragment key={i}>
            {block.items.map((item, j) => (
              <CueItem key={j} line={item} />
            ))}
          </Fragment>
        ) : (
          <Text key={i} style={s.cueHeading}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && "\n"}
                <PdfInline nodes={line.inline} />
              </Fragment>
            ))}
          </Text>
        ),
      )}
    </>
  );
}

/** One coaching section; blocks are cleaned for the PDF fonts first. */
function Section({ section, lang }: { section: CoachingSection; lang: Lang }): ReactNode {
  const clean = (part: CoachingPart): CoachingPart => ({ ...part, blocks: pdfCleanBlocks(part.blocks) });
  switch (section.kind) {
    case "goal": {
      const part = clean(section.part);
      return part.blocks.length ? (
        <View style={s.goal} wrap={false}>
          <Label>{partLabel(part, lang)}</Label>
          <Body blocks={part.blocks} />
        </View>
      ) : null;
    }
    case "pair": {
      const parts = section.parts.map(clean).filter((p) => p.blocks.length);
      if (!parts.length) return null;
      return (
        <View style={s.pair} wrap={false}>
          {parts.map((part, i) => (
            <Fragment key={part.key}>
              {i > 0 && <View style={s.pairGap} />}
              <View style={s.pairCol}>
                <Label>{partLabel(part, lang)}</Label>
                <Body blocks={part.blocks} />
              </View>
            </Fragment>
          ))}
        </View>
      );
    }
    case "cues": {
      const part = clean(section.part);
      return part.blocks.length ? (
        <View style={s.section}>
          <Label>{partLabel(part, lang)}</Label>
          <Cues blocks={part.blocks} />
        </View>
      ) : null;
    }
    case "box": {
      const part = clean(section.part);
      return part.blocks.length ? (
        <View style={s.boxed} wrap={false}>
          <Label>{partLabel(part, lang)}</Label>
          <Body blocks={part.blocks} />
        </View>
      ) : null;
    }
    case "labeled": {
      const part = clean(section.part);
      return part.blocks.length ? (
        <View style={s.section}>
          <Label>{partLabel(part, lang)}</Label>
          <Body blocks={part.blocks} />
        </View>
      ) : null;
    }
    default: {
      const blocks = pdfCleanBlocks(section.blocks);
      return blocks.length ? (
        <View style={s.section}>
          <Body blocks={blocks} />
        </View>
      ) : null;
    }
  }
}

function ExercisePage({ p, plan, lang }: { p: PhoneExercisePage; plan: PhonePlan; lang: Lang }) {
  const day = plan.dayTitles[p.dayIndex];
  const content = coachingContent(p.ex.instructions);
  const dose = doseLabel(p.ex, lang);
  const style: Style = s.page;
  return (
    <Page size={{ width: PAGE_W }} style={style}>
      <View id={p.anchor}>
        {p.index === 0 ? <View id={`day-${p.dayIndex}`} /> : null}
        <TopLine lang={lang} right={day} />
        {p.index === 0 && (
          <View>
            <Text style={s.dayTitle}>{day}</Text>
            <View style={s.dayRule} />
          </View>
        )}
        <VideoTile ex={p.ex} lang={lang} />
        <View style={s.nameRow}>
          <Text style={s.number}>{p.index + 1}</Text>
          <Text style={s.name}>{p.ex.name}</Text>
        </View>
        {(dose || content.optional) && (
          <View style={s.chips}>
            {dose ? (
              <View style={s.dose}>
                <Text style={[s.doseText, { fontSize: doseFontSize(dose) }]}>{dose}</Text>
              </View>
            ) : null}
            {content.optional ? (
              <View style={s.optional}>
                <Text style={s.optionalText}>{upper(t(lang, "view.optional"), lang)}</Text>
              </View>
            ) : null}
          </View>
        )}
        {content.sections.map((section, i) => (
          <Section key={i} section={section} lang={lang} />
        ))}
        {(p.back || p.next) && (
          <View style={s.nav}>
            {p.back ? (
              <Link src={`#${p.back}`} style={s.navLink}>
                {`‹ ${t(lang, "pdf.phone.back")}`}
              </Link>
            ) : (
              <View />
            )}
            {p.next ? (
              <Link src={`#${p.next.anchor}`} style={s.navNext}>
                {`${p.next.text} ›`}
              </Link>
            ) : null}
          </View>
        )}
        <Footer page={p.page} />
      </View>
    </Page>
  );
}

function PhoneDocument({ doc, lang }: { doc: ProgramDoc; lang: Lang }) {
  const plan = phonePlan(doc, lang);
  const month = doc.monthStart ? formatMonth(doc.monthStart, lang) : null;
  const monthTitle = !!doc.monthStart && titleIsMonth(doc.title, doc.monthStart);
  // "November 2026" on two lines, as the cover sets it.
  const title = monthTitle && month ? month.replace(/\s+(\d{4})$/, "\n$1") : doc.title;
  const firstName = firstNameOf(doc.clientName);
  const notes = pdfRichBlocks(doc.notes);
  const notesLabel = upper(t(lang, "pdf.notesFrom"), lang);

  return (
    <Document title={monthTitle && month ? month : doc.title} author={PDF_AUTHOR} creator={BRAND_NAME} producer={BRAND_NAME}>
      <Page size={{ width: PAGE_W }} style={s.coverPage}>
        <View id="contents" style={s.cover}>
          <View style={s.band} />
          <Text style={s.wordmark}>{BRAND_NAME}</Text>
          <Text style={s.eyebrow}>{upper(t(lang, "pdf.program"), lang)}</Text>
          <Text style={s.coverTitle}>{title}</Text>
          {!monthTitle && month ? <Text style={s.coverMonth}>{month}</Text> : null}
          {firstName ? <Text style={s.coverFor}>{t(lang, "pdf.forClient", { name: firstName })}</Text> : null}
          {doc.shareUrl ? <OnlineButton url={doc.shareUrl} lang={lang} marginTop={24} /> : null}
          <View style={s.toc}>
            {plan.hasNotes ? (
              <Link src="#notes" style={s.tocRow}>
                <Text style={s.tocText}>{t(lang, "pdf.notesFrom")}</Text>
                <Text style={s.tocArrow}>→</Text>
              </Link>
            ) : null}
            {plan.dayTitles.map((day, d) => (
              <Link key={d} src={`#day-${d}`} style={s.tocRow}>
                <Text style={s.tocText}>{day}</Text>
                <Text style={s.tocArrow}>→</Text>
              </Link>
            ))}
          </View>
          <View style={s.coverSpacer} />
          <Text style={s.signature}>{`${PDF_AUTHOR} · ${t(lang, "pdf.tagline")}`}</Text>
          <Footer page={1} />
        </View>
      </Page>

      {plan.hasNotes ? (
        <Page size={{ width: PAGE_W }} style={s.page}>
          <View id="notes">
            <TopLine lang={lang} />
            <Text style={s.notesLabel}>{notesLabel}</Text>
            <View style={s.notesBox}>
              <RichBlocks blocks={notes} s={NOTE_STYLES} m={NOTES} />
            </View>
            <Footer page={plan.notesPage!} />
          </View>
        </Page>
      ) : null}

      {plan.pages.map((p) => (
        <ExercisePage key={p.anchor} p={p} plan={plan} lang={lang} />
      ))}
    </Document>
  );
}

/** Render the phone PDF (thumbnails already attached, see build.ts). */
export async function renderPhonePdf(doc: ProgramDoc, lang: Lang): Promise<Buffer> {
  registerPdfFonts();
  await preparePdfFonts();
  try {
    return await renderToBuffer(<PhoneDocument doc={sanitizeDoc(doc)} lang={lang} />);
  } catch (err) {
    throw err instanceof Error ? err : new Error(`PDF render failed: ${String(err)}`);
  }
}
