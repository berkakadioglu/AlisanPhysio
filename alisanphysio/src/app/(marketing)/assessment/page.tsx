import type { Metadata } from "next";
import { ArrowDown, ShieldCheck } from "lucide-react";
import { normalizeAssessmentPlan } from "@/lib/assessment";
import { getLang } from "@/lib/i18n-server";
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
  searchParams: Promise<{ plan?: string | string[] }>;
}) {
  const [lang, query] = await Promise.all([getLang(), searchParams]);
  const copy = MARKETING.assessment;

  return (
    <main id="main-content" className="twa-assessment-page">
      <section
        className="twa-assessment-hero"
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
            <p data-twa-reveal>{marketingText(lang, copy.intro)}</p>
          </div>
          <div className="twa-assessment-hero__mark" data-twa-reveal>
            <ShieldCheck aria-hidden />
            <ArrowDown aria-hidden />
          </div>
        </div>
      </section>

      <section
        className="twa-assessment-form-section"
        aria-label={marketingText(lang, copy.formLabel)}
      >
        <div className="twa-container">
          <div className="twa-assessment-form-reveal" data-twa-reveal>
            <AssessmentForm
              lang={lang}
              initialPlan={normalizeAssessmentPlan(query.plan)}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
