import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { PUBLIC_SAMPLE_TOKEN } from "@/lib/brand";
import { monthMessage } from "@/lib/home-month";
import { PHONE_MOVES, type PhoneMove } from "@/lib/home-phone";
import { t as appText, type Lang } from "@/lib/i18n";
import {
  MARKETING,
  marketingTemplate,
  marketingText,
  priceLabel,
  sampleProgramHref,
  visibleFaqItems,
} from "@/lib/marketing-content";
import { PAIN_LEVELS, type PainLevel } from "@/lib/pain";
import BrandMark, { BareMark } from "@/components/brand-mark";
import FreeCallBooking from "@/components/free-call-booking";
import HomeVideoCard from "@/components/home-video-card";
import CallBar from "@/components/site/call-bar";
import ProgramStrip, { ProgramButton } from "@/components/site/program-strip";
import StaffStrip, { hiStaff } from "@/components/site/staff-strip";
import type { SiteViewer } from "@/lib/site-viewer";
import Cv from "./cv";
import Figure from "./figure";
import MovingFigure from "./moving-figure";
import PainCard from "./pain-card";
import Phone from "./phone";
import styles from "./home.module.css";
import booking from "./booking.module.css";

type Localized = Readonly<Record<Lang, string>>;

const DAY_FRAME = { width: 300, height: 480, below: 24 };
const CLOSING_FRAME = { width: 420, height: 470, below: 16 };

/**
 * The home page: the offer with a phone to try, his name, a month in three
 * cards, the coach, the plan with the free-call booking (#book), questions,
 * closing. All words live in lib/marketing-content.ts; what Alişan has not
 * delivered yet (intro video, portrait, his approach, unanswered questions) is
 * empty there and does not render.
 *
 * A signed-in client sees their own program first: a strip on top, and it is
 * what the big buttons open. No price and no booking in the hero for them.
 * Staff see what a visitor sees, with what waits for them on top, and the big
 * buttons lead to their own area.
 */
export default function HomePage({ lang, viewer }: { lang: Lang; viewer: SiteViewer }) {
  const t = <T extends Readonly<Record<Lang, unknown>>>(value: T) => marketingText(lang, value);
  const { hero, phone, month, coach, plans, faq, closing } = MARKETING;
  const price = priceLabel(t(MARKETING.pricing.plans[0].price));
  const cta = t(hero.primaryCta);
  const name = MARKETING.brand.trainerName;
  const approach = t(coach.approach).trim();
  const sampleHref = sampleProgramHref(PUBLIC_SAMPLE_TOKEN);
  const client = viewer.kind === "client" ? viewer : null;
  const own = client?.own ?? null;
  const staff = viewer.kind === "staff" ? viewer : null;
  const openStaff = (
    <Link href="/admin" className={styles.cta}>
      {t(MARKETING.staff.open)}
    </Link>
  );
  /** What a client's big buttons do. */
  const openProgram = own ? (
    <ProgramButton own={own} className={styles.cta} />
  ) : (
    <Link href="/dashboard" className={styles.cta}>
      {t(MARKETING.program.none)}
    </Link>
  );

  return (
    <main id="main-content" className={styles.home}>
      {own && <ProgramStrip own={own} />}
      {staff && <StaffStrip lang={lang} name={staff.firstName} waiting={staff.waiting} />}
      <section id="hero" className={styles.hero} aria-labelledby="hero-heading">
        <div className={styles.in}>
          <div>
            <h1 id="hero-heading">
              {t(hero.headline).map((line) => (
                <span key={line}>{line} </span>
              ))}
            </h1>
            <p className={styles.lead}>{t(hero.lead)}</p>
            <div className={styles.buy}>
              {client ? (
                openProgram
              ) : staff ? (
                <>
                  {openStaff}
                  {staff.ownProgram && (
                    <Link href="/dashboard" className={styles.ownProgram} data-twa-own-program>
                      {t(MARKETING.staff.own)}
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <dl>
                    <div>
                      <dt>{t(hero.free)}</dt>
                      <dd>{t(hero.freeNote)}</dd>
                    </div>
                    <div>
                      <dt>{price}</dt>
                      <dd>{t(hero.priceNote)}</dd>
                    </div>
                  </dl>
                  <a href="#book" className={styles.cta}>
                    {cta}
                  </a>
                </>
              )}
            </div>
          </div>
          <Phone
            cta={client ? null : cta}
            words={{
              label: t(phone.label),
              hint: t(phone.hint),
              yours: t(phone.yours),
              day: t(phone.day),
              set: t(phone.set),
              sets: t(phone.sets),
              reps: t(phone.reps),
              next: t(phone.next),
              again: t(phone.again),
              finished: t(phone.finished),
              exercises: Object.fromEntries(
                PHONE_MOVES.map((move) => {
                  const { name, reps, cue } = phone.exercises[move];
                  return [move, { name: t(name), reps, cue: t(cue) }];
                }),
              ) as Record<PhoneMove, { name: string; reps: number; cue: string }>,
            }}
          />
        </div>
      </section>

      <div className={styles.strip}>
        <p className={styles.in}>
          <b>{name}</b> <span>{t(hero.strip)}</span>
        </p>
      </div>

      <section id="month" className={`${styles.band} ${styles.month}`} aria-labelledby="month-heading">
        <div className={styles.in}>
          <h2 id="month-heading">{t(month.title)}</h2>
          <div className={styles.cards}>
            <Card title={t(month.link.title)} text={t(month.link.text)}>
              <LinkMessage lang={lang} />
            </Card>
            <Card title={t(month.days.title)} text={t(month.days.text)}>
              <ul className={`${styles.card} ${styles.days}`}>
                {month.days.list.map((day) => (
                  <li key={day.name.en}>
                    <span>
                      {t(day.name)}
                      <small>{marketingTemplate(t(month.days.count), { n: day.exercises })}</small>
                    </span>
                    <div>
                      <Figure move={day.move} at={day.at} frame={DAY_FRAME} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={t(month.pain.title)} text={t(month.pain.text)}>
              <PainCard
                words={{
                  question: t(month.pain.question),
                  from: t(month.pain.from),
                  answers: Object.fromEntries(
                    PAIN_LEVELS.map((level) => {
                      const { text, move, name, note } = month.pain.answers[level];
                      return [level, { level: appText(lang, `pain.${level}`), text: t(text), move, name: t(name), note: t(note) }];
                    }),
                  ) as Record<PainLevel, { level: string; text: string; move: "squat" | "sit"; name: string; note: string }>,
                }}
              />
            </Card>
          </div>
        </div>
      </section>

      <section id="coach" className={`${styles.band} ${styles.coach}`} aria-labelledby="coach-heading">
        <div className={styles.in}>
          {hero.videoId ? (
            <HomeVideoCard
              videoId={hero.videoId}
              previewLoop={hero.previewLoop}
              poster={hero.poster}
              caption={t(hero.caption)}
              playLabel={t(hero.playLabel)}
              videoTitle={t(hero.videoTitle)}
            />
          ) : coach.portrait ? (
            <div className={`${styles.panel} ${styles.photo}`}>
              <Image src={coach.portrait} alt={t(coach.portraitAlt)} fill sizes="(max-width: 980px) 100vw, 40vw" />
            </div>
          ) : (
            <div className={styles.panel} aria-hidden>
              <BareMark />
            </div>
          )}
          <div>
            <h2 id="coach-heading">{name}</h2>
            <p className={styles.role}>{t(coach.role)}</p>
            <p className={styles.quiet}>{t(coach.bio)}</p>
            {approach && <p className={styles.approach}>{approach}</p>}
            <Cv label={t(coach.moreLabel)}>
              <div className={styles.lists}>
                <CvList
                  title={t(coach.timelineLabel)}
                  rows={coach.timeline.map((row) => [t(row.title), `${t(row.place)}, ${row.years}`])}
                />
                <CvList title={t(coach.certificationsLabel)} rows={coach.certifications.map((row) => [t(row.name), t(row.line)])} />
              </div>
            </Cv>
          </div>
        </div>
      </section>

      <section id="plans" className={`${styles.band} ${styles.plan}`} aria-labelledby="plans-heading">
        <div className={styles.in}>
          <div>
            <h2 id="plans-heading">{t(plans.title)}</h2>
            <p className={styles.price}>{price}</p>
            <p className={styles.quiet}>{t(plans.priceNote)}</p>
            <ul className={styles.included}>
              {plans.included.map((item) => (
                <li key={item.title.en}>
                  <b>{t(item.title)}</b> <span>{t(item.line)}</span>
                </li>
              ))}
            </ul>
            {sampleHref && (
              <a href={sampleHref} className={styles.sample}>
                {t(plans.sampleLink)}
              </a>
            )}
          </div>
          <div id="book" className={booking.book}>
            <FreeCallBooking lang={lang} aside={<p className={booking.after}>{t(plans.afterNote)}</p>} />
          </div>
        </div>
      </section>

      <section id="faq" className={`${styles.band} ${styles.faq}`} aria-labelledby="faq-heading">
        <div className={styles.in}>
          <h2 id="faq-heading">{t(faq.title)}</h2>
          <div>
            {visibleFaqItems(faq.items).map((item, index) => (
              <details key={item.question.en} open={index === 0}>
                <summary>{t(item.question)}</summary>
                <p>{t(item.answer)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="closing" className={styles.closing} aria-labelledby="closing-heading">
        <div className={styles.in}>
          <div>
            <h2 id="closing-heading">{own ? own.words.yours : staff ? hiStaff(lang, staff.firstName) : t(client ? MARKETING.program.noneTitle : closing.title)}</h2>
            {client ? (
              openProgram
            ) : staff ? (
              openStaff
            ) : (
              <a href="#book" className={styles.cta}>
                {cta}
              </a>
            )}
          </div>
          <div className={styles.closingFigure}>
            <MovingFigure move="lunge" frame={CLOSING_FRAME} />
          </div>
        </div>
      </section>

      {viewer.kind === "visitor" && <CallBar label={cta} note={marketingTemplate(t(MARKETING.nav.callBarNote), { price })} />}
    </main>
  );
}

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div>
      {children}
      <h3>{title}</h3>
      <p className={styles.quiet}>{text}</p>
    </div>
  );
}

/** A chat with the link in it, as WhatsApp shows it. A picture: nothing in it can be tapped. */
function LinkMessage({ lang }: { lang: Lang }) {
  const copy = MARKETING.month.link;
  const text = (value: Localized) => marketingText(lang, value);
  const message = monthMessage(lang, text(copy.exampleName));
  return (
    <div className={`${styles.card} ${styles.chat}`}>
      <div className={styles.message}>
        <div className={styles.cover} data-number={message.picture.number}>
          <p>
            <BrandMark size={26} />
            {MARKETING.brand.name}
          </p>
          <p>
            {message.picture.lines.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </p>
        </div>
        <p className={styles.preview}>
          <b>{message.title}</b> <span>{message.description}</span>
        </p>
        <p>{text(copy.message)}</p>
        <u>{message.address}</u>
      </div>
    </div>
  );
}

function CvList({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {rows.map(([name, line]) => (
          <li key={name}>
            {name} {line && <span>{line}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
