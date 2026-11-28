import type { Metadata } from "next";
import { ArrowDown, ShieldCheck } from "lucide-react";
import { normalizeAssessmentPlan } from "@/lib/assessment";
import { getLang } from "@/lib/i18n-server";
import { isPrepParam } from "@/lib/prep";
import { MARKETING, marketingText } from "@/lib/marketing-content";
import AssessmentForm from "./assessment-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: marketingText(lang, MARKETING.assessment.metaTitle),
    description: marketingText(lang, MARKETING.assessment.metaDescription),
    // Without ?plan=…, so every plan variant consolidates on one URL.
    alternates: { canonical: "/assessment" },
  };
}

export default async function AssessmentPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; prep?: string | string[] }>;
}) {
  const [lang, query] = await Promise.all([getLang(), searchParams]);
  const copy = MARKETING.assessment;
  // Right after booking a free call: a compact header, so the form (and
  // "Confirm your details") is the first thing on screen, also on a phone.
  const prep = isPrepParam(query.prep);

  return (
    <main id="main-content" className="twa-assessment-page">
      <section
        className={`twa-assessment-hero${prep ? " twa-assessment-hero--prep" : ""}`}
        aria-labelledby="assessment-heading"
      >
        <div className="twa-container twa-assessment-hero__inner">
          <div className="twa-assessment-hero__copy">
            <div className="twa-section-kicker" data-twa-reveal>
              <span className="twa-section-index" aria-hidden>
                01
              </span>
              <p>{marketingText(lang, copy.eyebrow)}</p>
            </div>
            <h1 id="assessment-heading" data-twa-reveal>
              {marketingText(lang, copy.title)}
            </h1>
            {!prep && <p data-twa-reveal>{marketingText(lang, copy.intro)}</p>}
          </div>
          {!prep && (
            <div className="twa-assessment-hero__mark" data-twa-reveal>
              <ShieldCheck aria-hidden />
              <ArrowDown aria-hidden />
            </div>
          )}
        </div>
      </section>

      <section
        className={`twa-assessment-form-section${prep ? " twa-assessment-form-section--prep" : ""}`}
        aria-label={marketingText(lang, copy.formLabel)}
      >
        <div className="twa-container">
          <div className="twa-assessment-form-reveal" data-twa-reveal>
            <AssessmentForm
              lang={lang}
              initialPlan={normalizeAssessmentPlan(query.plan)}
              prepRequested={prep}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
