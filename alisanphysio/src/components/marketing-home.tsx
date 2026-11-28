import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Check, CheckCircle2, ChevronDown } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { MARKETING, marketingTemplate, marketingText, priceLabel } from "@/lib/marketing-content";
import FreeCallBooking from "@/components/free-call-booking";
import HomeStickyBar from "@/components/home-sticky-bar";
import HomeVideoCard from "@/components/home-video-card";

/** "01" with the thin rule after it: the section kicker of every home section. */
function Kicker({ index, label }: { index: number; label: string }) {
  return (
    <div className="twa-section-kicker" data-twa-reveal>
      <span className="twa-section-index" aria-hidden>
        {String(index).padStart(2, "0")}
      </span>
      <p>{label}</p>
    </div>
  );
}

/**
 * The home page as a short funnel: offer (hero) → price and booking (plans
 * band, #book) → how it works → the coach → questions → one closing call to
 * action. Copy lives in lib/marketing-content.ts.
 */
export default function MarketingHome({ lang }: { lang: Lang }) {
  const t = <T extends Readonly<Record<Lang, unknown>>>(value: T) => marketingText(lang, value);
  const { hero, plans, how, coach, faq, closing, stickyBar } = MARKETING;
  const plan = MARKETING.pricing.plans[0];
  const price = priceLabel(t(plan.price));
  const headlineLines = t(hero.headline);
  const primaryCta = t(hero.primaryCta);

  return (
    <main id="main-content" className="twa-main twa-home">
      <section id="hero" className="twa-hero" aria-labelledby="hero-heading">
        <div className="twa-container twa-hero__layout">
          <div className="twa-hero__rail" data-twa-reveal>
            <span className="twa-section-index">01</span>
            <span>{t(hero.scrollLabel)}</span>
            <ArrowDown aria-hidden />
          </div>
          <div className="twa-hero__content">
            <p className="twa-eyebrow twa-delay-1" data-twa-reveal>
              {t(hero.eyebrow)}
            </p>
            <h1
              id="hero-heading"
              className="twa-delay-2"
              data-twa-reveal
              style={{ "--headline-line-count": headlineLines.length } as CSSProperties}
            >
              {headlineLines.map((line, index) => (
                <span
                  key={index}
                  className="twa-hero__headline-line"
                  style={{ "--headline-line-index": index } as CSSProperties}
                >
                  <span data-line={line}>{line}</span>
                </span>
              ))}
              <span className="twa-hero__headline-sweep" aria-hidden="true">
                {headlineLines.join("\n")}
              </span>
            </h1>
          </div>
          <div className="twa-hero__intro twa-delay-3" data-twa-reveal>
            <p>{t(hero.subhead)}</p>
            <div className="twa-button-row">
              <a href="#book" className="twa-button twa-button--primary">
                {primaryCta}
                <ArrowDown aria-hidden />
              </a>
              <a href="#plans" className="twa-button twa-button--secondary">
                {marketingTemplate(t(hero.secondaryCta), { price })}
              </a>
            </div>
          </div>
          <div className="twa-hero__video" data-twa-reveal>
            <HomeVideoCard
              videoId={hero.videoId}
              previewLoop={hero.previewLoop}
              poster={hero.poster}
              posterAlt={t(hero.posterAlt)}
              caption={t(hero.caption)}
              playLabel={t(hero.playLabel)}
              videoTitle={t(hero.videoTitle)}
            />
          </div>
        </div>
        <div className="twa-credibility-strip" aria-label={t(hero.credibilityLabel)}>
          <div className="twa-container twa-credibility-strip__track">
            {hero.credibilityItems.map((item) => (
              <span key={item.en}>{t(item)}</span>
            ))}
          </div>
        </div>
      </section>

      <section id="plans" className="twa-plans" aria-labelledby="plans-heading">
        <div className="twa-container twa-plans__grid">
          <div className="twa-plans__offer">
            <Kicker index={2} label={t(plans.eyebrow)} />
            <h2 id="plans-heading" data-twa-reveal>
              {t(plans.title)}
            </h2>
            <div className="twa-plans__cards">
              <article className="twa-plan-card twa-plan-card--intro" data-twa-reveal>
                <h3>{t(plans.intro.name)}</h3>
                <p className="twa-plan-card__price">
                  <strong>{t(plans.intro.price)}</strong>
                </p>
                <p className="twa-plan-card__detail">{t(plans.intro.detail)}</p>
              </article>
              <article className="twa-plan-card twa-plan-card--monthly" data-twa-reveal>
                <h3>{t(plans.monthly.name)}</h3>
                <p className="twa-plan-card__price">
                  <strong>{price}</strong>
                  <span>{t(plans.monthly.period)}</span>
                </p>
                <p className="twa-plan-card__label">{t(plans.monthly.featuresLabel)}</p>
                <ul>
                  {MARKETING.pricing.sharedFeatures.map((feature) => (
                    <li key={feature.en}>
                      <Check aria-hidden />
                      <span>{t(feature)}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
          <div id="book" className="twa-plans__book">
            <FreeCallBooking lang={lang} />
          </div>
        </div>
      </section>

      <section id="how" className="twa-how" aria-labelledby="how-heading">
        <div className="twa-container">
          <Kicker index={3} label={t(how.eyebrow)} />
          <h2 id="how-heading" className="twa-how__title" data-twa-reveal>
            {t(how.title)}
          </h2>
          <ol className="twa-steps">
            {how.steps.map((step, index) => (
              <li key={step.title.en} className="twa-step" data-twa-reveal>
                <span className="twa-step__number" aria-hidden>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3>{t(step.title)}</h3>
                <p>{t(step.body)}</p>
                {"link" in step && (
                  <Link href={step.link.href} className="twa-step__link">
                    {t(step.link.label)}
                    <ArrowUpRight aria-hidden />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="coach" className="twa-coach" aria-labelledby="coach-heading">
        <div className="twa-container twa-coach__grid">
          <figure className="twa-coach__photo" data-twa-reveal>
            <Image
              src={coach.portrait}
              alt={t(coach.portraitAlt)}
              width={900}
              height={1200}
              sizes="(max-width: 899px) 100vw, 40vw"
            />
          </figure>
          <div className="twa-coach__copy">
            <Kicker index={4} label={t(coach.eyebrow)} />
            <h2 id="coach-heading" data-twa-reveal>
              {MARKETING.brand.trainerName}
            </h2>
            <p className="twa-coach__bio" data-twa-reveal>
              {t(coach.bio)}
            </p>
            <div className="twa-about__stats twa-coach__stats">
              {coach.stats.map((stat) => (
                <div key={stat.count}>
                  <strong data-twa-count={stat.count} data-twa-count-suffix={stat.suffix}>
                    {t(stat.value)}
                  </strong>
                  <span>{t(stat.label)}</span>
                </div>
              ))}
            </div>
            <details className="twa-coach__more">
              <summary>
                <span>{t(coach.moreLabel)}</span>
                <ChevronDown aria-hidden />
              </summary>
              <div className="twa-coach__background">
                {coach.background.map((paragraph) => (
                  <p key={paragraph.en}>{t(paragraph)}</p>
                ))}
                <div className="twa-about__credentials">
                  <p>{t(coach.credentialsLabel)}</p>
                  <ul>
                    {coach.credentials.map((credential) => (
                      <li key={credential.en}>
                        <CheckCircle2 aria-hidden />
                        <span>{t(credential)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>
          </div>
        </div>
      </section>

      <section id="faq" className="twa-faq" aria-labelledby="faq-heading">
        <div className="twa-container twa-faq__grid">
          <div className="twa-faq__heading">
            <Kicker index={5} label={t(faq.eyebrow)} />
            <h2 id="faq-heading" data-twa-reveal>
              {t(faq.title)}
            </h2>
          </div>
          <div className="twa-faq-list" data-twa-reveal>
            {faq.items.map((item, index) => (
              <details key={item.question.en}>
                <summary>
                  <span aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{t(item.question)}</strong>
                  <i aria-hidden />
                </summary>
                <p>{t(item.answer)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="twa-closing" aria-labelledby="closing-heading">
        <div className="twa-container twa-closing__inner">
          <h2 id="closing-heading" data-twa-reveal>
            {t(closing.title)}
          </h2>
          <a href="#book" className="twa-button twa-button--primary" data-twa-reveal>
            {primaryCta}
            <ArrowUp aria-hidden />
          </a>
        </div>
      </section>

      <HomeStickyBar label={t(stickyBar.label)} text={t(stickyBar.text)} cta={t(stickyBar.cta)} />
    </main>
  );
}
