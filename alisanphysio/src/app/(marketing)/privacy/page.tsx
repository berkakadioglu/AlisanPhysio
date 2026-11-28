import type { Metadata } from "next";
import { PRIVACY_CONTACT } from "@/lib/brand";
import { getLang } from "@/lib/i18n-server";
import { MARKETING, marketingText, pageTitle } from "@/lib/marketing-content";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: pageTitle(marketingText(lang, MARKETING.privacy.page)),
    description: marketingText(lang, MARKETING.privacy.description),
    alternates: { canonical: "/privacy" },
  };
}

/**
 * /privacy: what the free-call booking and the assessment collect, in plain
 * words. The deletion line names PRIVACY_CONTACT (lib/brand.ts) once it is
 * set; until then it says how to ask without an address.
 */
export default async function PrivacyPage() {
  const lang = await getLang();
  const copy = MARKETING.privacy;
  const contact = PRIVACY_CONTACT.trim();

  return (
    <main id="main-content" className="twa-privacy">
      <div className="twa-container twa-privacy__inner">
        <p className="twa-eyebrow">{marketingText(lang, copy.eyebrow)}</p>
        <h1>{marketingText(lang, copy.title)}</h1>
        <p className="twa-privacy__intro">{marketingText(lang, copy.intro)}</p>
        {copy.sections.map((section) => {
          const text =
            "bodyNoContact" in section && !contact
              ? marketingText(lang, section.bodyNoContact)
              : marketingText(lang, section.body);
          const [before, after] = text.split("{contact}");
          return (
            <section key={section.heading.en} className="twa-privacy__section">
              <h2>{marketingText(lang, section.heading)}</h2>
              <p>
                {after === undefined ? (
                  before
                ) : (
                  <>
                    {before}
                    <a href={`mailto:${contact}`}>{contact}</a>
                    {after}
                  </>
                )}
              </p>
            </section>
          );
        })}
      </div>
    </main>
  );
}
