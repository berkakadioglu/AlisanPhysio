import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { SOCIAL_LINKS } from "@/lib/brand";
import {
  MARKETING,
  marketingTemplate,
  marketingText,
} from "@/lib/marketing-content";
import StudioCredit from "@/components/studio-credit";
import styles from "@/components/home/site.module.css";

/**
 * The quiet public footer: copyright, four links, the social profiles that
 * have a URL (SOCIAL_LINKS in lib/brand.ts; an empty one is not rendered),
 * then the service note and the studio credit.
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
    <footer className={styles.footer}>
      <div>
        <span>
          {marketingTemplate(marketingText(lang, copy.copyright), {
            year: new Date().getFullYear(),
            brand: MARKETING.brand.name,
          })}
        </span>
        <nav aria-label={marketingText(lang, copy.navLabel)}>
          {copy.links.map((link) => (
            <Link key={link.href} href={link.href} prefetch={prefetch}>
              {marketingText(lang, link.label)}
            </Link>
          ))}
        </nav>
        {social.length > 0 && (
          <ul aria-label={marketingText(lang, copy.socialLabel)}>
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
      <div>
        <span>{marketingText(lang, copy.serviceNote)}</span>
        <StudioCredit lang={lang} variant="marketing" />
      </div>
    </footer>
  );
}
