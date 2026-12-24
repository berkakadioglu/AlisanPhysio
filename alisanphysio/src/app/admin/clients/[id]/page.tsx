import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdminHeader from "@/app/admin/admin-header";
import { DESK_HEADING } from "@/app/admin/desk-styles";
import { requireStaff } from "@/lib/admin-auth";
import { pageTitle } from "@/lib/brand";
import { daysByProgram, loadClientPrograms, loadLeftOut } from "@/lib/client-page-data";
import { loadUsername } from "@/lib/client-username";
import { formatMonth, isLang, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { localToday, programTimeZone } from "@/lib/month";
import { programInUse, programOfMonth, replacedOn } from "@/lib/month-programs";
import { whenText } from "@/lib/pain-desk";
import { loadStills } from "@/lib/pain-desk-data";
import { initialsOf } from "@/lib/program-home";
import { isUuid } from "@/lib/records";
import { loadDailyChecks, loadPainReports, loadTraining } from "@/lib/records-data";
import { SHARE_UNAVAILABLE, loadShareStates } from "@/lib/share-state";
import { writingMonth } from "@/lib/shelf";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Complaint, Profile, ProgramReview } from "@/lib/types";
import { countedWorkouts } from "@/lib/workout-days";
import ClientNotes from "./client-notes";
import ClientPage from "./client-page";
import ProgramReviewsList from "./program-reviews-list";

export const metadata: Metadata = {
  title: pageTitle("Client"),
};

export default async function AdminClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ manage?: string }>;
}) {
  const [{ id }, { manage }, { supabase, profile: viewer }, lang] = await Promise.all([params, searchParams, requireStaff(), getLang()]);
  if (!isUuid(id)) notFound();

  const [{ data: client }, authUser, username, programs, { data: reviews }, { data: notes }, training, pain] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, language, created_at, timezone, height_cm, nutrition_enabled")
      .eq("id", id)
      .maybeSingle<Profile & { language: string | null }>(),
    createAdminClient().auth.admin.getUserById(id),
    loadUsername(supabase, id),
    loadClientPrograms(supabase, id, lang),
    // The monthly reviews this client sent (staff read via RLS).
    supabase
      .from("program_reviews")
      .select("id, client_id, program_id, days_attended, programs_done, hard_exercises, note, created_at, programs!inner(title, month_start_date, kind)")
      .eq("client_id", id)
      .eq("programs.kind", "client")
      .order("created_at", { ascending: false })
      .returns<ProgramReview[]>(),
    supabase
      .from("complaints")
      .select("id, client_id, body, created_at")
      .eq("client_id", id)
      .order("created_at", { ascending: false })
      .returns<Complaint[]>(),
    loadTraining(supabase, id),
    loadPainReports(supabase, id),
  ]);
  if (!client) notFound();

  const email = authUser.data?.user?.email ?? "";
  const clientLang: Lang = isLang(client.language) ? client.language : "en";
  const isClient = client.role === "client";
  const now = new Date();
  const today = localToday(now, client.timezone);
  const home = programInUse(programs, today);
  const [shares, leftOut, stills, daily] = await Promise.all([
    loadShareStates(supabase, programs.map((p) => p.id)),
    isClient && home ? loadLeftOut(supabase, home.id, lang) : [],
    loadStills(supabase, pain),
    isClient && programs.some((p) => p.days.some((d) => d.daily)) ? loadDailyChecks(supabase, id, programs[0].monthStart) : [],
  ]);

  const displayName = client.full_name?.trim() || email || "?";
  // What Alişan writes for now, like the shelf he came from.
  const writing = writingMonth(localToday(now, viewer.timezone));
  const onPage = programs.map((p) => {
    const until = replacedOn(programs, p, client.timezone);
    // The client's own address leads to the newest program of the month, so an older one has none.
    return { ...p, until, share: { ...(shares.get(p.id) ?? SHARE_UNAVAILABLE), username: until ? null : username } };
  });
  const viewerZone = programTimeZone(viewer.timezone);

  const firstName = displayName.split(/\s+/)[0];
  const initials = initialsOf(displayName, lang);

  return (
    <div className="min-h-dvh">
      <AdminHeader />
      <ClientPage
        lang={lang}
        name={displayName}
        initials={initials}
        line={isClient ? t(lang, "client.since", { month: formatMonth(client.created_at.slice(0, 10), lang) }) : t(lang, `role.${client.role}`)}
        manage={manage === "1"}
        account={{
          id,
          name: displayName,
          firstName,
          signIn: { lang: clientLang, fullName: client.full_name, username, email },
          nutrition: client.nutrition_enabled,
          height: client.height_cm,
          role: client.role,
          isAdmin: viewer.role === "admin",
          isSelf: viewer.id === id,
        }}
        month={{
          client: { id, name: client.full_name ?? null, firstName, initials, lang: clientLang },
          programs: onPage,
          home: home?.id ?? null,
          today,
          writing: { month: writing, written: programOfMonth(programs, writing) !== null },
          // What was recorded for the daily routine before it was one does not count.
          training: isClient ? { ...training, workouts: countedWorkouts(training.workouts, daysByProgram(programs)) } : null,
          daily,
          leftOut,
          reports: pain.map((r) => ({
            id: r.id,
            name: r.name,
            picture: stills.get(r.id) ?? null,
            level: r.level,
            day: localToday(new Date(r.at), client.timezone),
            when: whenText(lang, r.at, now, viewerZone),
          })),
        }}
      >
        {!!reviews?.length && (
          <section aria-labelledby="sec-reviews" className="min-w-0">
            <h2 id="sec-reviews" className={`mb-2.5 ${DESK_HEADING}`}>
              {t(lang, "review.staffHeading")}
            </h2>
            <ProgramReviewsList reviews={reviews} lang={lang} />
          </section>
        )}
        <ClientNotes notes={notes ?? []} timeZone={viewerZone} lang={lang} />
      </ClientPage>
    </div>
  );
}
