import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { BRAND_NAME } from "@/lib/constants";
import type { Profile, ClientProgram, ProgramReview } from "@/lib/types";
import { daysCount, formatDay, formatMonth, isLang, t, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import {
  PAST_VISIBLE,
  copyToNextMonth,
  editHref,
  firstNameOr,
  latestBefore,
  layoutClientProgrammes,
  libraryCopyHref,
  monthName,
  newProgrammeHref,
  reviewDates,
  viewAsClientHref,
  type CopyTarget,
} from "@/lib/admin-client-programmes";
import AdminHeader from "@/app/admin/admin-header";
import type { ShareTarget } from "@/app/admin/share-dialog";
import { SHARE_UNAVAILABLE, loadShareStates } from "@/lib/share-state";
import NutritionToggle from "./nutrition-toggle";
import ClientActionsMenu from "./client-actions-menu";
import ProgramReviewsList from "./program-reviews-list";
import ProgrammeRows, { type ProgrammeRowData } from "./programme-rows";
import { EmptySlot, ProgrammeSlotCard } from "./programme-slot";
import type { CopyView } from "./programme-actions";
import { countPill, primaryButton, secondaryButton, sectionLabel } from "./ui";

export const metadata: Metadata = {
  title: `Client · ${BRAND_NAME}`,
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

  const rows = programs ?? [];
  const shares = await loadShareStates(supabase, rows.map((p) => p.id));
  const layout = layoutClientProgrammes(rows, new Date(), client.timezone);
  const usedMonths = rows.map((p) => p.month_start_date);
  const reviewed = reviewDates(reviews ?? [], client.timezone);

  const displayName = client.full_name?.trim() || email || t(lang, "catalog.unnamedClient");
  const firstName = firstNameOr(client.full_name, displayName);

  const copyView = (p: ProgramWithCount): CopyView | null => {
    const target: CopyTarget | null = copyToNextMonth(p, layout, usedMonths, id);
    if (!target) return null;
    if (target.kind === "free") return { kind: "free", monthName: monthName(target.month, lang), href: target.href };
    return {
      kind: "taken",
      monthName: monthName(target.month, lang),
      sourceName: monthName(p.month_start_date, lang),
      openHref: target.openHref,
      freeName: monthName(target.freeMonth, lang),
      freeHref: target.freeHref,
    };
  };
  const shareTarget = (p: ProgramWithCount): ShareTarget => ({
    programId: p.id,
    kind: "client",
    title: p.title,
    monthStart: p.month_start_date,
    clientName: client.full_name ?? null,
    defaultLang: clientLang,
  });
  const rowData = (p: ProgramWithCount, withReview: boolean): ProgrammeRowData => {
    const titles = dayTitlesOf(p);
    const sent = reviewed.get(p.id);
    return {
      id: p.id,
      month: formatMonth(p.month_start_date, lang),
      days: daysCount(lang, titles.length),
      titles: titles.map((title, i) => title.trim() || t(lang, "prog.day", { n: i + 1 })).join(" · "),
      review: withReview
        ? sent
          ? { label: t(lang, "acp.reviewSent", { date: formatDay(sent, lang) }), sent: true }
          : { label: t(lang, "acp.noReview"), sent: false }
        : null,
      editHref: editHref(id, p.id),
      menu: {
        monthLabel: formatMonth(p.month_start_date, lang),
        firstName,
        copy: copyView(p),
        libraryHref: libraryCopyHref(p.id),
        share: { target: shareTarget(p), initial: shares.get(p.id) ?? SHARE_UNAVAILABLE },
        pdfId: p.id,
        viewHref: viewAsClientHref(id, p.id),
      },
    };
  };

  const slots = [
    { key: "current", eyebrow: t(lang, "dash.thisMonth"), month: layout.thisMonth, programme: layout.current },
    { key: "next", eyebrow: t(lang, "acp.nextMonth"), month: layout.nextMonth, programme: layout.next },
  ] as const;

  return (
    <div className="min-h-screen">
      <AdminHeader container="max-w-6xl" />

      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand transition hover:text-brand-hover"
        >
          <span aria-hidden>←</span> {t(lang, "admin.allClients")}
        </Link>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-foreground break-words sm:text-3xl">
                {displayName}
              </h1>
              {client.role === "admin" && (
                <span className="rounded-full border border-brand/30 bg-brand-tint px-2.5 py-0.5 text-xs font-semibold text-brand">
                  {t(lang, "role.admin")}
                </span>
              )}
            </div>
            {client.full_name?.trim() && email && (
              <p className="mt-1.5 break-words text-sm text-muted-foreground">
                {email}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/clients/${id}/view`} className={secondaryButton}>
              {t(lang, "admin.viewData")}
            </Link>
            <NutritionToggle clientId={id} enabled={client.nutrition_enabled} firstName={firstName} />
            <Link href={newProgrammeHref(id)} className={primaryButton}>
              <span aria-hidden className="text-base leading-none">
                +
              </span>
              {t(lang, "np.title")}
            </Link>
            <ClientActionsMenu
              clientId={id}
              fullName={client.full_name ?? ""}
              email={email}
              language={clientLang}
              height={client.height_cm}
              role={client.role}
              displayName={displayName}
              firstName={firstName}
              isAdmin={isAdmin}
              isSelf={viewer.id === id}
              openDetails={manage === "1"}
            />
          </div>
        </div>

        <div className="mt-10 space-y-10">
          <section aria-labelledby="sec-programmes">
            <h2 id="sec-programmes" className={`mb-4 px-1 ${sectionLabel}`}>
              {t(lang, "acp.programmes")}
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {slots.map(({ key, eyebrow, month, programme }) => {
                if (!programme) {
                  const earlier = latestBefore(rows, month);
                  return (
                    <EmptySlot
                      key={key}
                      lang={lang}
                      eyebrow={eyebrow}
                      monthStart={month}
                      continueFrom={
                        earlier
                          ? {
                              monthName: monthName(earlier.month_start_date, lang),
                              href: newProgrammeHref(id, { copyFrom: earlier.id, month }),
                            }
                          : null
                      }
                      chooserHref={newProgrammeHref(id, { month })}
                    />
                  );
                }
                return (
                  <ProgrammeSlotCard
                    key={key}
                    lang={lang}
                    eyebrow={eyebrow}
                    accent={key === "current"}
                    programme={{
                      id: programme.id,
                      title: programme.title,
                      monthStart: programme.month_start_date,
                      dayTitles: dayTitlesOf(programme),
                      exerciseCount: programme.exercises[0]?.count ?? 0,
                    }}
                    copy={copyView(programme)}
                    firstName={firstName}
                    editHref={editHref(id, programme.id)}
                    viewHref={viewAsClientHref(id, programme.id)}
                    libraryHref={libraryCopyHref(programme.id)}
                    shareTarget={shareTarget(programme)}
                    shareInitial={shares.get(programme.id) ?? SHARE_UNAVAILABLE}
                  />
                );
              })}
            </div>
          </section>

          {layout.later.length > 0 && (
            <section aria-labelledby="sec-later">
              <div className="mb-3 flex items-center gap-2.5 px-1">
                <h2 id="sec-later" className={sectionLabel}>
                  {t(lang, "acp.later")}
                </h2>
                <span className={countPill}>{layout.later.length}</span>
              </div>
              <ProgrammeRows rows={layout.later.map((p) => rowData(p, false))} />
            </section>
          )}

          {layout.past.length > 0 && (
            <section aria-labelledby="sec-past">
              <div className="mb-3 flex items-center gap-2.5 px-1">
                <h2 id="sec-past" className={sectionLabel}>
                  {t(lang, "bucket.past")}
                </h2>
                <span className={countPill}>{layout.past.length}</span>
              </div>
              <ProgrammeRows rows={layout.past.map((p) => rowData(p, true))} limit={PAST_VISIBLE} showReview />
            </section>
          )}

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
        </div>
      </main>
    </div>
  );
}
