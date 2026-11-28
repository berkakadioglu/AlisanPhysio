import Image from "next/image";
import type { CSSProperties } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { PUBLIC_SAMPLE_TOKEN } from "@/lib/brand";
import type { Lang } from "@/lib/i18n";
import {
  MARKETING,
  marketingTemplate,
  marketingText,
  priceLabel,
  sampleProgramHref,
  visibleFaqItems,
} from "@/lib/marketing-content";
import FreeCallBooking from "@/components/free-call-booking";
import PlanBand from "@/components/plan-band";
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
 * The home page as a short funnel: offer (hero, 01) → the coach (02) → the
 * plan and the free-call booking (03, #book) → questions (04) → one closing
 * call to action (tablet and desktop; phones have the sticky bar). Copy and
 * content live in lib/marketing-content.ts. Content Alişan has not delivered
 * yet (intro video, portrait, his approach in his own words, unanswered
 * questions) is empty there, and its markup does not render at all.
 */
export default function MarketingHome({ lang }: { lang: Lang }) {
  const t = <T extends Readonly<Record<Lang, unknown>>>(value: T) => marketingText(lang, value);
  const { hero, plans, coach, faq, closing, stickyBar } = MARKETING;
  const plan = MARKETING.pricing.plans[0];
  const price = priceLabel(t(plan.price));
  const headlineLines = t(hero.headline);
  const primaryCta = t(hero.primaryCta);
  const hasVideo = hero.videoId !== "" || hero.previewLoop !== "";
  const hasPortrait = coach.portrait !== "";
  const approach = t(coach.approach).trim();
  const questions = visibleFaqItems(faq.items);
  const name = MARKETING.brand.trainerName;

  return (
    <main id="main-content" className="twa-main twa-home">
      <section id="hero" className="twa-hero" aria-labelledby="hero-heading">
        <div className={`twa-container twa-hero__layout${hasVideo ? "" : " twa-hero__layout--solo"}`}>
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
            <div className="twa-button-row twa-hero__cta">
              <a href="#book" className="twa-button twa-button--primary">
                {primaryCta}
                <ArrowDown aria-hidden />
              </a>
              <p className="twa-hero__price">{marketingTemplate(t(hero.priceLine), { price })}</p>
            </div>
            <a href="#coach" className="twa-coach-chip" aria-label={t(hero.coachChip.label)}>
              {hasPortrait ? (
                <span className="twa-coach-chip__avatar twa-coach-chip__avatar--photo">
                  <Image src={coach.portrait} alt="" fill sizes="3.25rem" />
                </span>
              ) : (
                <span className="twa-coach-chip__avatar" aria-hidden="true">{coach.initials}</span>
              )}
              <span className="twa-coach-chip__text">
                <strong>{name}</strong>
                <span>
                  {t(hero.coachChip.role)}
                  <span className="twa-coach-chip__languages"> · {t(hero.coachChip.languages)}</span>
                </span>
              </span>
              <ArrowDown className="twa-coach-chip__arrow" aria-hidden />
            </a>
          </div>
          {hasVideo && (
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
          )}
        </div>
        <div className="twa-credibility-strip" aria-label={t(hero.credibilityLabel)}>
          <div className="twa-container twa-credibility-strip__track">
            {hero.credibilityItems.map((item) => (
              <span key={item.en}>{t(item)}</span>
            ))}
          </div>
        </div>
      </section>

      <section id="coach" className="twa-coach" aria-labelledby="coach-heading">
        <div className={`twa-container twa-coach__grid${hasPortrait ? " twa-coach__grid--photo" : ""}`}>
          <div className="twa-coach__kicker">
            <Kicker index={2} label={t(coach.eyebrow)} />
          </div>
          {hasPortrait && (
            <figure className="twa-coach__photo" data-twa-reveal>
              <Image
                src={coach.portrait}
                alt={t(coach.portraitAlt)}
                fill
                sizes="(max-width: 1023px) 12rem, 30vw"
              />
            </figure>
          )}
          <div className="twa-coach__id" data-twa-reveal>
            <h2 id="coach-heading">{name}</h2>
            <p className="twa-coach__role">
              <strong>{t(coach.role)}</strong>
              <span>{t(coach.languages)}</span>
            </p>
          </div>
          <div className="twa-coach__body">
            {approach && (
              <p className="twa-coach__approach" data-twa-reveal>
                {approach}
              </p>
            )}
            <ul className="twa-coach-stats" aria-label={t(coach.statsLabel)} data-twa-reveal>
              {coach.stats.map((stat) => (
                <li key={stat.value.en}>
                  {"count" in stat ? (
                    <strong data-twa-count={stat.count} data-twa-count-suffix={stat.suffix}>
                      {t(stat.value)}
                    </strong>
                  ) : (
                    <strong>{t(stat.value)}</strong>
                  )}
                  <span>{t(stat.label)}</span>
                </li>
              ))}
            </ul>
            <div className="twa-coach__facts" data-twa-reveal>
              <div>
                <h3 className="twa-coach__label">{t(coach.timelineLabel)}</h3>
                <ol className="twa-timeline">
                  {coach.timeline.map((row) => (
                    <li key={row.years + row.title.en}>
                      <span className="twa-timeline__years">{row.years}</span>
                      <span>
                        {t(row.title)}
                        <span className="twa-timeline__place"> · {t(row.place)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                <h3 className="twa-coach__label">{t(coach.certificationsLabel)}</h3>
                <ul className="twa-certs">
                  {coach.certifications.map((cert) => (
                    <li key={cert.name.en}>
                      <strong>{t(cert.name)}</strong>
                      {[t(cert.detail), t(cert.issuer)]
                        .filter((part) => part !== "")
                        .map((part) => ` · ${part}`)
                        .join("")}
                    </li>
                  ))}
                </ul>
              </div>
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
              </div>
            </details>
          </div>
        </div>
      </section>

      {/* Plan band: heading + price, what's included (tiles from 768px, an
          accordion on phones), then the free-call booking (#book) with the
          "After you book" steps in its left column (after the card on phones). */}
      <section id="plans" className="twa-plans" aria-labelledby="plans-heading">
        <div className="twa-container twa-plans__layout">
          <div className="twa-plans__top">
            <div className="twa-plans__heading">
              <Kicker index={3} label={t(plans.eyebrow)} />
              <h2 id="plans-heading" data-twa-reveal>
                {t(plans.title).map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </h2>
            </div>
            <p className="twa-plans__price" data-twa-reveal>
              <strong>{price}</strong>
              <span>{t(plans.priceNote)}</span>
            </p>
          </div>
          <PlanBand
            label={t(plans.includedLabel)}
            items={plans.included.map((item) => ({
              id: item.id,
              title: t(item.title),
              short: t(item.short),
              detail: t(item.detail),
            }))}
            sampleHref={sampleProgramHref(PUBLIC_SAMPLE_TOKEN)}
            sampleLabel={t(plans.sampleLink)}
          />
          <div id="book" className="twa-plans__book">
            <FreeCallBooking
              lang={lang}
              aside={
                <div className="twa-plans__after">
                  <h3>{t(plans.afterLabel)}</h3>
                  <ol>
                    {plans.afterSteps.map((step, index) => (
                      <li key={step.en}>
                        <span aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                        <span>{t(step)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              }
            />
          </div>
        </div>
      </section>

      <section id="faq" className="twa-faq" aria-labelledby="faq-heading">
        <div className="twa-container twa-faq__grid">
          <div className="twa-faq__heading">
            <Kicker index={4} label={t(faq.eyebrow)} />
            <h2 id="faq-heading" data-twa-reveal>
              {t(faq.title)}
            </h2>
          </div>
          <div className="twa-faq-list" data-twa-reveal>
            {questions.map((item) => (
              <details key={item.question.en}>
                <summary>
                  <strong>{t(item.question)}</strong>
                  <i aria-hidden />
                </summary>
                <p>{t(item.answer)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Tablet and desktop only: on phones the sticky bar does this job. */}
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
