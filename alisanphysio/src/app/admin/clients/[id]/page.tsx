import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { pageTitle } from "@/lib/brand";
import type { Profile, ClientProgram, Complaint, ProgramReview } from "@/lib/types";
import { bucketForMonthStart, programTimeZone, type Bucket } from "@/lib/month";
import { isLang, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import AdminHeader from "@/app/admin/admin-header";
import ProgramExportButton from "@/components/program-export-button";
import ShareButton from "@/app/admin/share-dialog";
import { CopySignInButton } from "@/app/admin/sign-in-messages";
import { loadUsername } from "@/lib/client-username";
import { SHARE_UNAVAILABLE, loadShareStates } from "@/lib/share-state";
import ProgramCard from "@/app/dashboard/program-card";
import ResetPasswordButton from "./reset-password-button";
import NutritionToggle from "./nutrition-toggle";
import ManageClientButton from "./manage-client-button";
import SendNotificationButton from "./send-notification-button";
import ProgramReviewsList from "./program-reviews-list";
import ClientNotes from "./client-notes";

export const metadata: Metadata = {
  title: pageTitle("Client"),
};

type ProgramWithCount = ClientProgram & {
  exercises: { count: number }[];
  program_days: { title: string | null; order_index: number }[];
};

function dayTitlesOf(p: ProgramWithCount): string[] {
  return [...(p.program_days ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((d) => d.title ?? "");
}

const SECTIONS: { key: Bucket; labelKey: string; emptyKey: string }[] = [
  { key: "current", labelKey: "dash.thisMonth", emptyKey: "admin.emptyCurrent" },
  { key: "upcoming", labelKey: "bucket.upcoming", emptyKey: "admin.emptyUpcoming" },
  { key: "past", labelKey: "bucket.past", emptyKey: "admin.emptyPast" },
];

export default async function AdminClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ manage?: string }>;
}) {
  const { id } = await params;
  const { manage } = await searchParams;
  const { supabase, profile: viewer } = await requireStaff();
  const isAdmin = viewer.role === "admin";
  const lang = await getLang();

  const { data: client } = await supabase
    .from("profiles")
    .select("id, full_name, role, created_at, timezone, height_cm, nutrition_enabled")
    .eq("id", id)
    .maybeSingle<Profile>();

  if (!client) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: authUser } = await admin.auth.admin.getUserById(id);
  const email = authUser?.user?.email ?? "";

  // Client's stored UI language (best-effort; column may not exist pre-0004).
  const { data: langRow } = await supabase
    .from("profiles")
    .select("language")
    .eq("id", id)
    .maybeSingle<{ language: string | null }>();
  const clientLang: Lang = isLang(langRow?.language) ? langRow.language : "en";

  const username = await loadUsername(supabase, id);
  const signInClient = { lang: clientLang, fullName: client.full_name, username, email };

  const { data: programs } = await supabase
    .from("programs")
    .select(
      "id, kind, client_id, title, month_start_date, notes, created_at, exercises(count), program_days(title, order_index)",
    )
    .eq("kind", "client")
    .eq("client_id", id)
    .order("month_start_date", { ascending: false })
    .returns<ProgramWithCount[]>();

  // This user's submitted monthly reviews (staff read via RLS).
  const { data: reviews } = await supabase
    .from("program_reviews")
    .select("id, client_id, program_id, days_attended, programs_done, hard_exercises, note, created_at, programs!inner(title, month_start_date, kind)")
    .eq("client_id", id)
    .eq("programs.kind", "client")
    .order("created_at", { ascending: false })
    .returns<ProgramReview[]>();

  const { data: notes } = await supabase
    .from("complaints")
    .select("id, client_id, body, created_at")
    .eq("client_id", id)
    .order("created_at", { ascending: false })
    .returns<Complaint[]>();

  const rows = programs ?? [];
  const shares = await loadShareStates(supabase, rows.map((p) => p.id));
  const buckets: Record<Bucket, ProgramWithCount[]> = {
    past: [],
    current: [],
    upcoming: [],
  };
  for (const p of rows) buckets[bucketForMonthStart(p.month_start_date, new Date(), client.timezone)].push(p);
  buckets.upcoming.reverse();

  const displayName = client.full_name?.trim() || email || "Unnamed client";

  return (
    <div className="min-h-screen">
      <AdminHeader container="max-w-3xl" />

      <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-brand"
        >
          <span aria-hidden>←</span> {t(lang, "admin.allClients")}
        </Link>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-foreground break-words sm:text-3xl">
                {displayName}
              </h1>
              {client.role !== "client" && (
                <span className="rounded-full border border-brand/30 bg-brand-tint px-2.5 py-0.5 text-xs font-semibold text-brand">
                  {t(lang, `role.${client.role}`)}
                </span>
              )}
            </div>
            {client.full_name?.trim() && email && (
              <p className="mt-1.5 break-words text-sm text-muted-foreground">
                {email}
              </p>
            )}
            {username && (
              <p className="mt-1 break-words text-sm font-medium text-brand" data-twa-username>
                trainwithalisan.com/{username}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/clients/${id}/view`}
              className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand"
            >
              {t(lang, "admin.viewData")}
            </Link>
            <Link
              href={`/admin/clients/${id}/nutrition`}
              className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-muted-foreground shadow-sm transition hover:border-brand/40 hover:text-brand"
            >
              {t(lang, "nutri.managePlan")}
            </Link>
            <NutritionToggle clientId={id} enabled={client.nutrition_enabled} />
            <ManageClientButton
              clientId={id}
              fullName={client.full_name ?? ""}
              email={email}
              username={username}
              language={clientLang}
              height={client.height_cm}
              role={client.role}
              isAdmin={isAdmin}
              isSelf={viewer.id === id}
              defaultOpen={manage === "1"}
            />
            <ResetPasswordButton clientId={id} client={signInClient} />
            {client.role === "client" && <CopySignInButton client={signInClient} />}
            <SendNotificationButton userId={id} userName={displayName} />
            <Link
              href={`/admin/clients/${id}/programs/new`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-solid px-4 py-2.5 text-sm font-semibold text-brand-solid-fg shadow-soft transition hover:bg-brand-solid-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <span aria-hidden className="text-base leading-none">
                +
              </span>{" "}
              {t(lang, "admin.newProgram")}
            </Link>
          </div>
        </div>

        <div className="mt-10 space-y-10">
          {SECTIONS.map(({ key, labelKey, emptyKey }) => (
            <section key={key} aria-labelledby={`sec-${key}`}>
              <div className="mb-4 flex items-center gap-2.5 px-1">
                <h2
                  id={`sec-${key}`}
                  className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
                >
                  {t(lang, labelKey)}
                </h2>
                <span className="rounded-full bg-pill px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {buckets[key].length}
                </span>
              </div>

              {buckets[key].length > 0 ? (
                <div className="space-y-4">
                  {buckets[key].map((program) => (
                    <div key={program.id} className="space-y-1.5">
                      <ProgramCard
                        id={program.id}
                        title={program.title}
                        monthStartDate={program.month_start_date}
                        notes={program.notes}
                        exerciseCount={program.exercises[0]?.count ?? 0}
                        dayTitles={dayTitlesOf(program)}
                        accent={key === "current"}
                        href={`/admin/clients/${id}/programs/${program.id}/edit`}
                      />
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1">
                          <ProgramExportButton
                            mode="program"
                            id={program.id}
                            compact
                            align="left"
                          />
                          <ShareButton
                            compact
                            target={{
                              programId: program.id,
                              kind: "client",
                              title: program.title,
                              monthStart: program.month_start_date,
                              clientName: client.full_name ?? null,
                              defaultLang: clientLang,
                            }}
                            initial={{ ...(shares.get(program.id) ?? SHARE_UNAVAILABLE), username }}
                          />
                        </div>
                        <Link
                          href={`/admin/clients/${id}/view/${program.id}`}
                          className="text-xs font-medium text-muted-foreground transition hover:text-brand"
                        >
                          {t(lang, "admin.viewAsUser")} <span aria-hidden>↗</span>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-border bg-surface/50 px-5 py-8 text-center text-sm text-subtle-foreground">
                  {t(lang, emptyKey)}
                </p>
              )}
            </section>
          ))}

          {/* Monthly reviews the user submitted (read-only for staff). */}
          <section aria-labelledby="sec-reviews">
            <div className="mb-4 flex items-center gap-2.5 px-1">
              <h2
                id="sec-reviews"
                className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
              >
                {t(lang, "review.staffHeading")}
              </h2>
              <span className="rounded-full bg-pill px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                {reviews?.length ?? 0}
              </span>
            </div>
            <ProgramReviewsList reviews={reviews ?? []} lang={lang} />
          </section>

          <ClientNotes notes={notes ?? []} timeZone={programTimeZone(viewer.timezone)} lang={lang} />
        </div>
      </main>
    </div>
  );
}
