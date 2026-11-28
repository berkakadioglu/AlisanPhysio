import StudioCredit from "@/components/studio-credit";
import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { SOCIAL_LINKS } from "@/lib/brand";
import {
  MARKETING,
  marketingTemplate,
  marketingText,
} from "@/lib/marketing-content";

/**
 * The compact public footer: wordmark, four links, the social profiles that
 * have a URL (SOCIAL_LINKS in lib/brand.ts; an empty one is not rendered),
 * then one small line with the copyright, the studio credit and the service note.
 */
export default function MarketingFooter({
  lang,
  prefetch = true,
}: {
  lang: Lang;
  prefetch?: boolean;
}) {
  const copy = MARKETING.footer;
  const social = (Object.keys(copy.socialNames) as (keyof typeof copy.socialNames)[])
    .map((key) => ({ key, name: copy.socialNames[key], href: SOCIAL_LINKS[key].trim() }))
    .filter((link) => link.href !== "");

  return (
    <footer className="twa-footer">
      <div className="twa-container twa-footer__grid">
        <Link href="/" prefetch={prefetch} className="twa-wordmark">
          {MARKETING.brand.name}
        </Link>

        <nav
          className="twa-footer__links"
          aria-label={marketingText(lang, copy.navLabel)}
        >
          {copy.links.map((link) => (
            <Link key={link.href} href={link.href} prefetch={prefetch}>
              {marketingText(lang, link.label)}
            </Link>
          ))}
        </nav>

        {social.length > 0 && (
          <ul className="twa-footer__social" aria-label={marketingText(lang, copy.socialLabel)}>
            {social.map((link) => (
              <li key={link.key}>
                <a href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="twa-container twa-footer__bottom">
        <span>
          {marketingTemplate(marketingText(lang, copy.copyright), {
            year: new Date().getFullYear(),
            brand: MARKETING.brand.name,
          })}
        </span>
        <StudioCredit lang={lang} variant="marketing" />
        <span>{marketingText(lang, copy.serviceNote)}</span>
      </div>
    </footer>
  );
}
