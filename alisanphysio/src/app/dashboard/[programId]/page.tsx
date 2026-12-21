import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { pageTitle } from "@/lib/brand";
import type { ClientProgram, ProgramDay } from "@/lib/types";
import { bucketForMonthStart } from "@/lib/month";
import { isReviewDue, reviewContext } from "@/lib/reviews";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { openDayFromParam } from "@/lib/share-link";
import type { ExerciseWithVideo } from "@/lib/program-detail";
import { DASHBOARD_BASE } from "@/lib/client-view";
import ProgrammeDetailContent from "./programme-detail-content";

type Props = {
  params: Promise<{ programId: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
};

/** "Upper body | Train with Alisan" on a day's address, else "Program | ...". */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ programId }, { day }, lang] = await Promise.all([params, searchParams, getLang()]);
  const fallback = pageTitle(t(lang, "dash.tab.programme"));
  if (!day) return { title: fallback };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { title: fallback };
  const { data: days } = await supabase
    .from("program_days")
    .select("title, order_index, exercises(id), programs!inner(client_id)")
    .eq("program_id", programId)
    .eq("programs.client_id", user.id)
    .order("order_index", { ascending: true })
    .returns<{ title: string | null; exercises: { id: string }[] }[]>();
  // The page leaves out days without exercises, so their numbers do too.
  const shown = (days ?? []).filter((d) => d.exercises.length > 0);
  const open = openDayFromParam(day, shown.length);
  const title = open === null ? null : shown[open].title?.trim();
  return { title: title ? pageTitle(title) : fallback };
}

export default async function ProgramDetailPage({ params }: Props) {
  const { programId } = await params;
  const supabase = await createClient();
  const lang = await getLang();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // RLS guarantees a client can only read a program that is theirs; anything
  // else comes back empty → 404.
  const { data: program } = await supabase
    .from("programs")
    .select("id, kind, client_id, title, month_start_date, notes, created_at")
    .eq("kind", "client")
    .eq("id", programId)
    .eq("client_id", user.id)
    .maybeSingle<ClientProgram>();

  if (!program) {
    notFound();
  }

  const [{ data: exercises }, { data: dayRows }] = await Promise.all([
    supabase
      .from("exercises")
      .select(
        "id, program_id, name, sets, reps, instructions, media_url, order_index, library_id, day_id, exercise_library(youtube_url)",
      )
      .eq("program_id", program.id)
      .order("order_index", { ascending: true })
      .returns<ExerciseWithVideo[]>(),
    supabase
      .from("program_days")
      .select("id, program_id, title, order_index, created_at")
      .eq("program_id", program.id)
      .order("order_index", { ascending: true })
      .returns<ProgramDay[]>(),
  ]);

  const context = await reviewContext();
  const badge = bucketForMonthStart(program.month_start_date, context.now, context.timeZone);
  const items = exercises ?? [];
  const dayList = dayRows ?? [];

  const reviewed = context.reviewedPrograms.has(program.id);
  const reviewable = reviewed || isReviewDue(program.month_start_date, context.now, context.timeZone);

  return (
    <ProgrammeDetailContent
      lang={lang}
      program={program}
      items={items}
      dayList={dayList}
      badge={badge}
      reviewed={reviewed}
      reviewable={reviewable}
      base={DASHBOARD_BASE}
      readOnly={false}
    />
  );
}
