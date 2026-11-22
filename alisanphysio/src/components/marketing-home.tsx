import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  HeartPulse,
  MessageCircle,
  PanelsTopLeft,
  Play,
  Plus,
  RefreshCw,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import type { Lang } from "@/lib/i18n";
import {
  MARKETING,
  marketingText,
} from "@/lib/marketing-content";
import { youtubeEmbedUrl } from "@/lib/youtube";

const benefitIcons: Record<string, LucideIcon> = {
  stethoscope: Stethoscope,
  heartPulse: HeartPulse,
  portal: PanelsTopLeft,
  message: MessageCircle,
  chart: BarChart3,
  refresh: RefreshCw,
};

function SectionIndex({ value }: { value: number }) {
  return (
    <span className="twa-section-index" aria-hidden>
      {String(value).padStart(2, "0")}
    </span>
  );
}

function HeroMedia({ lang }: { lang: Lang }) {
  const copy = MARKETING.hero;
  const videoId = marketingText(lang, copy.videoId);

  return (
    <div className="twa-hero-media" data-twa-reveal>
      {videoId ? (
        <iframe
          src={`${youtubeEmbedUrl(videoId)}?rel=0`}
          title={marketingText(lang, copy.videoTitle)}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <div className="twa-hero-poster">
          <Image
            src={copy.poster}
            alt={marketingText(lang, copy.posterAlt)}
            fill
            priority
            sizes="(max-width: 767px) 100vw, 70vw"
          />
          <div className="twa-hero-poster__scrim" />
          <span className="twa-hero-poster__play" aria-hidden>
            <Play fill="currentColor" />
          </span>
          <p>{marketingText(lang, copy.comingSoon)}</p>
        </div>
      )}
    </div>
  );
}

export default function MarketingHome({ lang }: { lang: Lang }) {
  const hero = MARKETING.hero;
  const about = MARKETING.about;
  const why = MARKETING.why;
  const demoEntry = MARKETING.demoEntry;
  const next = MARKETING.next;
  const headlineLines = marketingText(lang, hero.headline);

  return (
    <main id="main-content" className="twa-main">
      <section id="hero" className="twa-hero" aria-labelledby="hero-heading">
        <div className="twa-container twa-hero__copy">
          <div className="twa-hero__rail" data-twa-reveal>
            <SectionIndex value={1} />
            <span>{marketingText(lang, hero.scrollLabel)}</span>
            <ArrowDown aria-hidden />
          </div>
          <div className="twa-hero__content">
            <p className="twa-eyebrow twa-delay-1" data-twa-reveal>
              {marketingText(lang, hero.eyebrow)}
            </p>
            <h1
              id="hero-heading"
              className="twa-delay-2"
              data-headline={headlineLines.join("\n")}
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
            <div className="twa-hero__intro twa-delay-3" data-twa-reveal>
              <p>{marketingText(lang, hero.subhead)}</p>
              <div className="twa-button-row">
                <Link href="/pricing" className="twa-button twa-button--primary">
                  {marketingText(lang, hero.primaryCta)}
                  <ArrowUpRight aria-hidden />
                </Link>
                <Link href="/#about" className="twa-button twa-button--secondary">
                  {marketingText(lang, hero.secondaryCta)}
                </Link>
              </div>
            </div>
          </div>
        </div>
        <div
          className="twa-credibility-strip"
          aria-label={marketingText(lang, hero.credibilityLabel)}
        >
          <div className="twa-container twa-credibility-strip__track">
            {hero.credibilityItems.map((item) => (
              <span key={item.en}>{marketingText(lang, item)}</span>
            ))}
          </div>
        </div>
        <div className="twa-container twa-hero__media-wrap">
          <HeroMedia lang={lang} />
        </div>
      </section>

      <section id="about" className="twa-about" aria-labelledby="about-heading">
        <div className="twa-container twa-about__grid">
          <div className="twa-about__copy">
            <div className="twa-section-kicker" data-twa-reveal>
              <SectionIndex value={2} />
              <p>{marketingText(lang, about.eyebrow)}</p>
            </div>
            <h2 id="about-heading" data-twa-reveal>
              {marketingText(lang, about.title)}
            </h2>
            <div className="twa-about__bio" data-twa-reveal>
              {about.bio.map((paragraph) => (
                <p key={paragraph.en}>
                  {marketingText(lang, paragraph)}
                </p>
              ))}
            </div>
            <div className="twa-about__credentials" data-twa-reveal>
              <p>{marketingText(lang, about.credentialsLabel)}</p>
              <ul>
                {about.credentials.map((credential) => (
                  <li key={credential.en}>
                    <CheckCircle2 aria-hidden />
                    <span>{marketingText(lang, credential)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <figure className="twa-about__portrait" data-twa-reveal>
            <Image
              src={about.portrait}
              alt={marketingText(lang, about.portraitAlt)}
              width={900}
              height={1200}
              sizes="(max-width: 767px) 100vw, 42vw"
            />
            <figcaption>{MARKETING.brand.trainerName}</figcaption>
          </figure>
          <div className="twa-about__stats">
            {about.stats.map((stat) => (
              <div key={stat.count}>
                <strong
                  data-twa-count={stat.count}
                  data-twa-count-suffix={stat.suffix}
                >
                  {marketingText(lang, stat.value)}
                </strong>
                <span>{marketingText(lang, stat.label)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="why" className="twa-why" aria-labelledby="why-heading">
        <div className="twa-container">
          <div className="twa-section-heading twa-section-heading--split">
            <div className="twa-section-kicker" data-twa-reveal>
              <SectionIndex value={3} />
              <p>{marketingText(lang, why.eyebrow)}</p>
            </div>
            <h2 id="why-heading" data-twa-reveal>
              {marketingText(lang, why.title)}
            </h2>
            <p data-twa-reveal>{marketingText(lang, why.intro)}</p>
          </div>
          <div className="twa-benefit-grid">
            {why.items.map((item, index) => {
              const Icon = benefitIcons[item.icon];
              return (
                <article
                  key={item.icon}
                  className={`twa-benefit twa-benefit--${index + 1}`}
                  data-twa-reveal
                >
                  <Icon aria-hidden />
                  <span aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                  <h3>{marketingText(lang, item.title)}</h3>
                  <p>{marketingText(lang, item.body)}</p>
                </article>
              );
            })}
          </div>
          <div className="twa-demo-entry" data-twa-reveal>
            <div>
              <p className="twa-eyebrow">
                {marketingText(lang, demoEntry.eyebrow)}
              </p>
              <h3>{marketingText(lang, demoEntry.title)}</h3>
              <p>{marketingText(lang, demoEntry.body)}</p>
            </div>
            <Link
              href={demoEntry.href}
              className="twa-button twa-button--secondary"
            >
              {marketingText(lang, demoEntry.cta)}
              <ArrowUpRight aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <div
        id="ticker"
        className="twa-ticker"
        aria-label={marketingText(lang, MARKETING.ticker.label)}
      >
        <div className="twa-ticker__track" aria-hidden>
          {[0, 1].map((group) => (
            <div className="twa-ticker__group" key={group}>
              {MARKETING.ticker.words.map((word) => (
                <span key={`${group}-${word.en}`}>
                  {marketingText(lang, word)}
                  <Plus aria-hidden />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section id="next" className="twa-next" aria-labelledby="next-heading">
        <div className="twa-container twa-next__inner">
          <div className="twa-section-kicker" data-twa-reveal>
            <SectionIndex value={4} />
            <p>{marketingText(lang, next.eyebrow)}</p>
          </div>
          <h2 id="next-heading" data-twa-reveal>
            {marketingText(lang, next.title)}
          </h2>
          <p data-twa-reveal>{marketingText(lang, next.body)}</p>
          <div className="twa-button-row" data-twa-reveal>
            <Link href="/pricing" className="twa-button twa-button--primary">
              {marketingText(lang, next.primaryCta)}
              <ArrowUpRight aria-hidden />
            </Link>
            <Link href="/fms" className="twa-button twa-button--secondary">
              {marketingText(lang, next.secondaryCta)}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
