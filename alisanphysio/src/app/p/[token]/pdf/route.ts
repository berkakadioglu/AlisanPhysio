import type { NextRequest } from "next/server";
import { isLang, type Lang } from "@/lib/i18n";
import { exportProgramPdf, pdfFileName, pdfResponse, pdfVariantOf } from "@/lib/pdf/build";
import type { PdfDay, ProgramDoc } from "@/lib/pdf/program-pdf";
import { shareOrigin, shareUrl } from "@/lib/share-link";
import { loadSharedProgram } from "@/lib/shared-program-server";

// react-pdf + fs font reads need the Node.js runtime (not Edge).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Save a copy" on the private link page: the phone PDF (`format=phone`) or
 * the A4 PDF, for the same enabled token, built from exactly what the link
 * page shows (get_shared_program). A link that is off, replaced or unknown
 * answers 404 like the page. The PDF is shown INLINE (with its file name for
 * the viewer's Save / Share): clients open the link from WhatsApp, and in-app
 * browsers drop attachments without a word.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const langParam = url.searchParams.get("lang");
  const lang: Lang = isLang(langParam) ? langParam : "en";
  const variant = pdfVariantOf(url.searchParams.get("format"));

  const program = await loadSharedProgram(token, lang);
  if (!program) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const days: PdfDay[] = program.days.map((day) => ({
    title: day.title,
    ...(day.daily && { daily: true }),
    // What Alişan skipped is not on paper.
    exercises: day.exercises.filter((exercise) => !exercise.off).map((exercise) => ({
      name: exercise.name,
      sets: exercise.sets,
      reps: exercise.reps,
      instructions: exercise.instructions,
      videoId: exercise.videoId,
      thumb: null,
    })),
  }));
  const doc: ProgramDoc = {
    title: program.title,
    notes: program.notes,
    monthStart: program.monthStart,
    clientName: program.firstName,
    days,
    shareUrl: shareUrl(token, shareOrigin(url.origin)),
  };

  try {
    const buf = await exportProgramPdf(doc, lang, {}, variant);
    const name =
      program.kind === "client"
        ? pdfFileName({ kind: "client", lang, firstName: program.firstName, monthStart: program.monthStart, title: program.title, variant })
        : pdfFileName({ kind: "catalog", lang, title: program.title, variant });
    const res = pdfResponse(buf, name, true);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    console.error(`[share-pdf] (${lang}, ${variant}) failed`, err);
    return new Response("PDF export failed", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
