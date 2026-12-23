import type { NextRequest } from "next/server";
import { requireStaff } from "@/lib/admin-auth";
import { adjustRows } from "@/lib/adjustments";
import { clientAddressUrl } from "@/lib/client-address";
import { loadUsername } from "@/lib/client-username";
import { isLang, type Lang } from "@/lib/i18n";
import type { Program } from "@/lib/types";
import type { ProgramDoc } from "@/lib/pdf/program-pdf";
import { exportProgramPdf, groupIntoDays, pdfFileName, pdfVariantOf, type RawExercise } from "@/lib/pdf/build";
import { replacedOn } from "@/lib/month-programs";
import { loadMonthPrograms } from "@/lib/month-programs-data";
import { loadAdjustments } from "@/lib/records-data";
import { enabledShareUrl, loadShareState } from "@/lib/share-state";
import { deliverPdf, deliveryFailure, pdfDelivery } from "@/lib/pdf/delivery";

// react-pdf + fs font reads need the Node.js runtime (not Edge).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Measured 1–4 s for a 38-exercise programme; the cap stops a runaway render.
export const maxDuration = 60;

type ExRow = RawExercise & {
  day_id: string | null;
  exercise_library: { youtube_url: string | null } | null;
};

/**
 * Export a saved program (by id) as a standalone PDF. Staff-gated. Opened
 * directly it is shown inline (Safari's PDF viewer); the "Save as PDF" button
 * navigates here with `download=1&token=…` — see src/lib/pdf/delivery.ts.
 * `variant=phone` is the phone PDF. The A4 cover carries a QR code and the
 * phone cover a link line: to the client's own address for a client's month,
 * else (also for an older programme of a month, which that address no longer
 * opens) to the private link while that is switched on.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { supabase } = await requireStaff();
  const { id } = await params;
  const url = new URL(req.url);
  const langParam = url.searchParams.get("lang");
  const lang: Lang = isLang(langParam) ? langParam : "en";
  const variant = pdfVariantOf(url.searchParams.get("variant"));
  const delivery = pdfDelivery(url);

  const { data: program } = await supabase
    .from("programs")
    .select("id, kind, client_id, title, month_start_date, notes")
    .eq("id", id)
    .maybeSingle<Program>();
  if (!program) return deliveryFailure(delivery, 404, "Not found");

  const [{ data: exRows }, { data: dayRows }, { data: profile }, share, username, adjustments, month] =
    await Promise.all([
      supabase
        .from("exercises")
        .select(
          "name, sets, reps, instructions, media_url, library_id, day_id, order_index, exercise_library(youtube_url)",
        )
        .eq("program_id", id)
        .order("order_index", { ascending: true })
        .returns<ExRow[]>(),
      supabase
        .from("program_days")
        .select("id, title, order_index")
        .eq("program_id", id)
        .order("order_index", { ascending: true })
        .returns<{ id: string; title: string | null; order_index: number }[]>(),
      program.kind === "client" ? supabase
        .from("profiles")
        .select("full_name")
        .eq("id", program.client_id)
        .maybeSingle<{ full_name: string | null }>() : Promise.resolve({ data: null }),
      loadShareState(supabase, id),
      program.kind === "client" ? loadUsername(supabase, program.client_id) : null,
      program.kind === "client" ? loadAdjustments(supabase, id) : [],
      program.kind === "client" ? loadMonthPrograms(supabase, program.client_id, program.month_start_date).catch(() => []) : [],
    ]);
  const own = month.find((p) => p.id === id);
  const replaced = own !== undefined && replacedOn(month, own, null) !== null;

  const exercises: RawExercise[] = (exRows ?? []).map((e) => ({
    ...e,
    youtube_url: e.exercise_library?.youtube_url ?? null,
  }));

  const doc: ProgramDoc = {
    title: program.title,
    notes: program.notes,
    monthStart: program.month_start_date,
    clientName: program.kind === "client" ? profile?.full_name?.trim() || null : null,
    // The month as the client sees it now: without what is skipped, with what was changed.
    days: groupIntoDays(dayRows ?? [], adjustRows(exercises, adjustments)),
    // A client's month carries their own address, in the language of the PDF.
    shareUrl: username && !replaced
      ? clientAddressUrl(username, program.month_start_date, lang, url.origin)
      : enabledShareUrl(share, url.origin),
  };

  try {
    const buf = await exportProgramPdf(doc, lang, {}, variant);
    const name =
      program.kind === "client"
        ? pdfFileName({ kind: "client", lang, firstName: doc.clientName, monthStart: program.month_start_date, title: program.title, variant })
        : pdfFileName({ kind: "catalog", lang, title: program.title, variant });
    return deliverPdf(buf, name, delivery);
  } catch (err) {
    console.error(`[pdf-export] program ${id} (${lang}, ${variant}) failed`, err);
    return deliveryFailure(delivery, 500, "PDF export failed");
  }
}
