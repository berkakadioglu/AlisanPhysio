import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { pageTitle } from "@/lib/brand";
import { formatMonth, t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { thisMonthISO, isReviewDue, daysInMonth } from "@/lib/month";
import { reviewProgram } from "@/lib/month-programs";
import { loadMonthPrograms } from "@/lib/month-programs-data";
import { reviewContext } from "@/lib/reviews";
import { daysByProgram, loadClientPrograms } from "@/lib/client-page-data";
import { loadTraining } from "@/lib/records-data";
import { countedWorkouts } from "@/lib/workout-days";
import DashboardSectionIntro from "@/components/dashboard-section-intro";
import ReviewForm, { type ReviewProgram } from "./review-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: pageTitle(t(await getLang(), "title.review")) };
}

type ProgramRow = {
  id: string;
  title: string;
  month_start_date: string;
  program_days: { id: string; title: string | null; order_index: number; is_daily?: boolean }[];
  exercises: { id: string; name: string; order_index: number; day_id: string | null }[];
};

type ReviewRow = {
  days_attended: number | null;
  programs_done: { id: string; title: string }[];
  hard_exercises: { id: string; name: string }[];
  note: string | null;
};


export default async function ProgramReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ program?: string }>;
}) {
  const supabase = await createClient();
  const lang = await getLang();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { program: requestedId } = await searchParams;
  const context = await reviewContext();
  // One review per month: whichever program of the month was asked for, it is about the one that was
  // reviewed already, else about the month's newest.
  const all = await loadMonthPrograms(supabase, user.id);
  const asked = requestedId ? all.find((p) => p.id === requestedId) : undefined;
  const target = requestedId && !asked ? null : asked && context.reviewedPrograms.has(asked.id)
    ? asked
    : reviewProgram(all, asked?.monthStart ?? thisMonthISO(context.now, context.timeZone), context.reviewedPrograms);
  const { data: rows, error } = target ? await supabase.from("programs")
    .select("id, title, month_start_date, program_days(*), exercises(id, name, order_index, day_id)")
    .eq("kind", "client").eq("client_id", user.id).eq("id", target.id).returns<ProgramRow[]>() : { data: [], error: null };
  if (error) throw new Error("Could not load review programme");
  const selected = rows?.[0];
  const month = selected?.month_start_date ?? thisMonthISO(context.now, context.timeZone);
  const due = !!selected && isReviewDue(month, context.now, context.timeZone);
  const programs: ReviewProgram[] = (rows ?? []).map((p) => {
    const days = [...(p.program_days ?? [])].sort(
      (a, b) => a.order_index - b.order_index,
    );
    const byOrder = (a: { order_index: number }, b: { order_index: number }) =>
      a.order_index - b.order_index;
    // The daily routine is not a workout: the review does not ask about it.
    const dayList: ReviewProgram["days"] = days.filter((d) => !d.is_daily).map((d) => ({
      title: d.title,
      exercises: p.exercises
        .filter((e) => e.day_id === d.id)
        .sort(byOrder)
        .map((e) => ({ id: e.id, name: e.name })),
    }));
    const orphans = p.exercises
      .filter((e) => !days.some((d) => d.id === e.day_id))
      .sort(byOrder)
      .map((e) => ({ id: e.id, name: e.name }));
    if (orphans.length > 0) dayList.push({ title: null, exercises: orphans });
    return { id: p.id, title: p.title, days: dayList };
  });

  const { data: existing } = selected ? await supabase.from("program_reviews")
    .select("days_attended, programs_done, hard_exercises, note")
    .eq("client_id", user.id).eq("program_id", selected.id).maybeSingle<ReviewRow>() : { data: null };

  // What the app knows of the month: the client is not asked for it again.
  const [training, everyProgram] =
    due && !existing ? await Promise.all([loadTraining(supabase, user.id), loadClientPrograms(supabase, user.id, lang)]) : [null, []];
  const daysOf = daysByProgram(everyProgram);

  return (
      <main id="main-content" className="mx-auto min-w-0 max-w-4xl">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-brand"
        >
          <span aria-hidden>←</span> {t(lang, "prog.back")}
        </Link>

        <div className="mt-5"><DashboardSectionIntro eyebrow={formatMonth(month, lang)} title={t(lang, "review.clientHeading")} /></div>

        <div className="mt-8">
          {!selected || (!due && !existing) ? (
            <p className="rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-14 text-center text-sm text-subtle-foreground">
              {t(lang, selected ? "review.notDue" : "review.none")}
            </p>
          ) : (
            <>
            {existing && <p className="mb-4 font-semibold text-brand">{t(lang, "review.submitted")}</p>}
            <ReviewForm
              programId={selected.id}
              month={month}
              training={countedWorkouts(training?.workouts ?? [], daysOf)}
              daysOf={daysOf}
              maxDays={daysInMonth(month)}
              programs={existing ? [{ id: selected.id, title: existing.programs_done[0]?.title ?? selected.title, days: [{ title: null, exercises: existing.hard_exercises }] }] : programs}
              initialDays={existing?.days_attended != null ? String(existing.days_attended) : ""}
              initialDone={(existing?.programs_done ?? []).map((p) => p.id)}
              initialHard={(existing?.hard_exercises ?? []).map((e) => e.id)}
              initialNote={existing?.note ?? ""}
              isEdit={!!existing}
            />
            </>
          )}
        </div>
      </main>
  );
}
