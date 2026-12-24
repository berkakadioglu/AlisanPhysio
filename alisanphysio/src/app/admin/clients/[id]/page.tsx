import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdminHeader from "@/app/admin/admin-header";
import { DESK_HEADING, DESK_MAIN, DESK_QUIET, DESK_SMALL } from "@/app/admin/desk-styles";
import { CopySignInButton } from "@/app/admin/sign-in-messages";
import LinkPulse from "@/components/client-home/link-pulse";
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
import { newProgramHref, writingMonth } from "@/lib/shelf";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Complaint, Profile, ProgramReview } from "@/lib/types";
import { monthName } from "@/lib/week";
import { countedWorkouts } from "@/lib/workout-days";
import ClientNotes from "./client-notes";
import ClientOverview from "./client-overview";
import ManageClientButton from "./manage-client-button";
import NutritionToggle from "./nutrition-toggle";
import ProgramReviewsList from "./program-reviews-list";
import ResetPasswordButton from "./reset-password-button";
import SendNotificationButton from "./send-notification-button";

export const metadata: Metadata = {
  title: pageTitle("Client"),
};

/** The newest pain reports; the rest is one tap away. */
const REPORTS_SHOWN = 3;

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
  const newest = pain.slice(0, REPORTS_SHOWN);
  const [shares, leftOut, stills, daily] = await Promise.all([
    loadShareStates(supabase, programs.map((p) => p.id)),
    isClient && home ? loadLeftOut(supabase, home.id, lang) : [],
    loadStills(supabase, newest),
    isClient && programs.some((p) => p.days.some((d) => d.daily)) ? loadDailyChecks(supabase, id, programs[0].monthStart) : [],
  ]);

  const displayName = client.full_name?.trim() || email || "?";
  const signInClient = { lang: clientLang, fullName: client.full_name, username, email };
  // What Alişan writes for now, like the shelf he came from.
  const writing = writingMonth(localToday(now, viewer.timezone));
  const written = programOfMonth(programs, writing);
  // From the 20th that is the next month: the one the client trains with now stays one tap away.
  const thisMonth = `${today.slice(0, 7)}-01`;
  const current = writing === thisMonth ? null : programOfMonth(programs, thisMonth);
  const onPage = programs.map((p) => {
    const until = replacedOn(programs, p, client.timezone);
    // The client's own address leads to the newest program of the month, so an older one has none.
    return { ...p, until, share: { ...(shares.get(p.id) ?? SHARE_UNAVAILABLE), username: until ? null : username } };
  });
  const viewerZone = programTimeZone(viewer.timezone);

  return (
    <div className="min-h-dvh">
      <AdminHeader />
      <main className="mx-auto max-w-7xl px-4 pb-14 pt-5 sm:px-7">
        <div className="mb-7 flex flex-wrap items-center gap-x-4 gap-y-4">
          <Link href="/admin" className={DESK_SMALL}>
            <LinkPulse>{t(lang, "account.back")}</LinkPulse>
          </Link>
          <div className="flex min-w-0 flex-1 basis-60 items-center gap-4">
            <span
              aria-hidden
              className="flex size-[54px] flex-none items-center justify-center rounded-full bg-[var(--bubble-own)] font-display text-xl font-extrabold text-brand"
            >
              {initialsOf(displayName, lang)}
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-[28px] font-extrabold leading-[1.1] tracking-[-0.015em] text-foreground [overflow-wrap:anywhere]">
                {displayName}
              </h1>
              <p className="mt-0.5 text-[15px] text-muted-foreground">
                {isClient ? t(lang, "client.since", { month: formatMonth(client.created_at.slice(0, 10), lang) }) : t(lang, `role.${client.role}`)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full max-sm:[&>*]:flex-1 max-sm:[&>*]:whitespace-nowrap max-sm:[&>*]:px-3 max-sm:[&>*]:text-[15px]">
            {isClient && <CopySignInButton client={signInClient} />}
            {current && (
              <Link href={`/admin/clients/${id}/programs/${current.id}/edit`} className={DESK_QUIET} data-twa-edit-current>
                <LinkPulse>{t(lang, "client.edit", { month: monthName(lang, thisMonth) })}</LinkPulse>
              </Link>
            )}
            <Link href={written ? `/admin/clients/${id}/programs/${written.id}/edit` : newProgramHref(id, writing)} className={DESK_MAIN} data-twa-write>
              <LinkPulse>{t(lang, written ? "client.openMonth" : "shelf.writeMonth", { month: monthName(lang, writing) })}</LinkPulse>
            </Link>
          </div>
        </div>

        <ClientOverview
          lang={lang}
          client={{ id, name: client.full_name ?? null, firstName: displayName.split(/\s+/)[0], lang: clientLang }}
          programs={onPage}
          home={home?.id ?? null}
          today={today}
          // What was recorded for the daily routine before it was one does not count.
          training={isClient ? { ...training, workouts: countedWorkouts(training.workouts, daysByProgram(programs)) } : null}
          daily={daily}
          leftOut={leftOut}
          reports={newest.map((r) => ({
            id: r.id,
            name: r.name,
            picture: stills.get(r.id) ?? null,
            level: r.level,
            when: whenText(lang, r.at, now, viewerZone),
          }))}
        />

        <div className="mt-10 grid gap-x-10 gap-y-8 lg:grid-cols-2">
          {!!reviews?.length && (
            <section aria-labelledby="sec-reviews" className="min-w-0">
              <h2 id="sec-reviews" className={`mb-2.5 ${DESK_HEADING}`}>
                {t(lang, "review.staffHeading")}
              </h2>
              <ProgramReviewsList reviews={reviews} lang={lang} />
            </section>
          )}
          <ClientNotes notes={notes ?? []} timeZone={viewerZone} lang={lang} />
          <section aria-labelledby="sec-account" className="min-w-0 lg:col-span-2" data-twa-account>
            <h2 id="sec-account" className={`mb-1.5 ${DESK_HEADING}`}>
              {t(lang, "client.account")}
            </h2>
            <p className="text-muted-foreground [overflow-wrap:anywhere]">{email}</p>
            {username && (
              <p className="font-medium text-brand [overflow-wrap:anywhere]" data-twa-username>
                trainwithalisan.com/{username}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-start gap-2">
              <Link href={`/admin/clients/${id}/view`} className={DESK_QUIET}>
                <LinkPulse>{t(lang, "admin.viewData")}</LinkPulse>
              </Link>
              <Link href={`/admin/clients/${id}/nutrition`} className={DESK_QUIET}>
                <LinkPulse>{t(lang, "nutri.managePlan")}</LinkPulse>
              </Link>
              <NutritionToggle clientId={id} enabled={client.nutrition_enabled} />
              <SendNotificationButton userId={id} userName={displayName} />
              <ResetPasswordButton clientId={id} client={signInClient} />
              <ManageClientButton
                clientId={id}
                fullName={client.full_name ?? ""}
                email={email}
                username={username}
                language={clientLang}
                height={client.height_cm}
                role={client.role}
                isAdmin={viewer.role === "admin"}
                isSelf={viewer.id === id}
                defaultOpen={manage === "1"}
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
