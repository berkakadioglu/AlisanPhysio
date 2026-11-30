import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BRAND_NAME } from "@/lib/constants";
import { formatMonth, t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { titleIsMonth } from "@/lib/program-detail";
import { dayIndexOrList } from "@/lib/day-list";
import { sharedPageTitle } from "@/lib/share-link";
import { loadSharedProgram } from "@/lib/shared-program-server";
import { workoutScopeForToken } from "@/lib/workout-scope";
import ProgrammeView from "@/components/programme-view/programme-view";
import StudioCredit from "@/components/studio-credit";
import SharedHeader from "./shared-header";

// Always read at request time: turning a link off or making a new one takes effect at once.
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
};

/** Never indexed, never followed; the token never leaves in a Referer (headers in next.config too). */
const PRIVATE: Pick<Metadata, "robots" | "referrer"> = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ token }, lang] = await Promise.all([params, getLang()]);
  const program = await loadSharedProgram(token, lang);
  return {
    ...PRIVATE,
    title: {
      absolute: program
        ? sharedPageTitle({ lang, monthStart: program.monthStart, title: program.title })
        : `${t(lang, "view.goneTitle")} | ${BRAND_NAME}`,
    },
  };
}

/**
 * The private programme link (/p/<token>), opened from WhatsApp on a phone,
 * often at the gym: no login, the month's programme with videos that play in
 * the page. Unknown, disabled and rotated tokens all 404 with the same
 * "no longer shared" page (./not-found.tsx).
 */
export default async function SharedProgrammePage({ params, searchParams }: Props) {
  const [{ token }, query, lang] = await Promise.all([params, searchParams, getLang()]);
  const program = await loadSharedProgram(token, lang);
  if (!program) notFound();

  const month = program.monthStart ? formatMonth(program.monthStart, lang) : null;
  const heading = month ?? program.title;
  // A client month titled something other than the month shows that title too.
  const subtitle = month && !titleIsMonth(program.title, program.monthStart!) ? program.title : null;
  const pdfHref = (format: "phone" | "a4") => `/p/${token}/pdf?format=${format}&lang=${lang}`;

  return (
    <div className="min-h-screen w-full bg-background">
      <SharedHeader />
      <main id="main-content" className="mx-auto max-w-2xl px-5 pb-10 sm:px-8">
        <ProgrammeView
          lang={lang}
          notes={program.notes}
          days={program.days}
          // No ?day (or a day that isn't there): the day list.
          initialDay={dayIndexOrList(query.day, program.days.length)}
          // Shown with the day list; a day screen starts with its bar instead.
          header={
            <section key="header" className="pt-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">{t(lang, "view.eyebrow")}</p>
              <h1 className="mt-1.5 break-words font-display text-[34px] font-extrabold leading-[1.05] tracking-tight text-foreground [overflow-wrap:anywhere]">
                {heading}
              </h1>
              {(subtitle || program.firstName) && (
                <p className="mt-2 text-[15px] text-muted-foreground">
                  {[subtitle, program.firstName ? t(lang, "view.for", { name: program.firstName }) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </section>
          }
          bleed
          workoutScope={workoutScopeForToken(token)}
        />

        <section className="mt-8 rounded-2xl border border-border bg-surface p-4 sm:p-5" aria-labelledby="save-copy">
          <h2 id="save-copy" className="text-base font-bold text-foreground">
            {t(lang, "view.saveCopy")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t(lang, "view.saveCopyHint")}</p>
          <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
            <a
              href={pdfHref("phone")}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-solid px-4 text-[15px] font-bold text-brand-solid-fg transition hover:bg-brand-solid-hover"
            >
              {t(lang, "view.phonePdf")}
            </a>
            <a
              href={pdfHref("a4")}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border px-4 text-[15px] font-semibold text-foreground transition hover:border-brand/40"
            >
              {t(lang, "view.a4Pdf")}
            </a>
          </div>
        </section>

        <footer className="mt-8 space-y-1 text-xs leading-relaxed text-muted-foreground">
          <p>{t(lang, "view.privateFooter")}</p>
          <p>
            <StudioCredit lang={lang} variant="marketing" />
          </p>
        </footer>
      </main>
    </div>
  );
}
