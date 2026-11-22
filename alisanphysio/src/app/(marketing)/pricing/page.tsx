import type { Metadata } from "next";
import { ArrowDown } from "lucide-react";
import { getLang } from "@/lib/i18n-server";
import { MARKETING, marketingText } from "@/lib/marketing-content";
import {
  MarketingFaq,
  MarketingPricingPlans,
} from "@/components/marketing-pricing";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: marketingText(lang, MARKETING.metadata.pricingTitle),
    description: marketingText(lang, MARKETING.metadata.pricingDescription),
    alternates: { canonical: "/pricing" },
  };
}

export default async function PricingPage() {
  const lang = await getLang();
  const copy = MARKETING.pricing;

  return (
    <main id="main-content" className="twa-pricing-page">
      <section className="twa-pricing-hero" aria-labelledby="pricing-page-heading">
        <div className="twa-container twa-pricing-hero__inner">
          <div className="twa-section-kicker" data-twa-reveal>
            <span className="twa-section-index" aria-hidden>01</span>
            <p>{marketingText(lang, copy.eyebrow)}</p>
          </div>
          <h1 id="pricing-page-heading" data-twa-reveal>
            {marketingText(lang, copy.pageTitle)}
          </h1>
          <div className="twa-pricing-hero__intro" data-twa-reveal>
            <p>{marketingText(lang, copy.pageIntro)}</p>
            <ArrowDown aria-hidden />
          </div>
        </div>
      </section>

      <section className="twa-pricing-page__plans" aria-label={marketingText(lang, copy.title)}>
        <div className="twa-container">
          <h2 className="sr-only">{marketingText(lang, copy.title)}</h2>
          <MarketingPricingPlans lang={lang} />
          <p className="twa-pricing-page__note" data-twa-reveal>
            {marketingText(lang, copy.gettingStartedNote)}
          </p>
        </div>
      </section>

      <section className="twa-faq" aria-labelledby="faq-heading">
        <div className="twa-container twa-faq__grid">
          <div className="twa-faq__heading">
            <div className="twa-section-kicker" data-twa-reveal>
              <span className="twa-section-index" aria-hidden>02</span>
              <p>{marketingText(lang, copy.faqEyebrow)}</p>
            </div>
            <h2 id="faq-heading" data-twa-reveal>
              {marketingText(lang, copy.faqTitle)}
            </h2>
            <p data-twa-reveal>{marketingText(lang, copy.faqIntro)}</p>
          </div>
          <MarketingFaq lang={lang} />
        </div>
      </section>
    </main>
  );
}
