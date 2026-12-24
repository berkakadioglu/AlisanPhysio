import { getLang } from "@/lib/i18n-server";
import { MARKETING, marketingTemplate, marketingText, priceLabel } from "@/lib/marketing-content";
import { waitingLine } from "@/lib/site-staff";
import { getSiteViewer } from "@/lib/site-viewer";
import MarketingFooter from "@/components/marketing-footer";
import MarketingMotion from "@/components/marketing-motion";
import MarketingNavbar from "@/components/marketing-navbar";
import type { MenuViewer } from "@/components/site/phone-menu";

const PORTAL = { visitor: "/login", client: "/dashboard", staff: "/admin" } as const;

/** Auth-aware chrome used only by the live marketing pages. */
export default async function MarketingSiteFrame({
  children,
  reveal = false,
}: Readonly<{
  children: React.ReactNode;
  /** The page reveals parts of itself on scroll (data-twa-reveal). */
  reveal?: boolean;
}>) {
  const { nav, hero } = MARKETING;
  const lang = await getLang();
  const viewer = await getSiteViewer(lang);
  const t = (value: Readonly<Record<typeof lang, string>>) => marketingText(lang, value);
  const price = priceLabel(MARKETING.pricing.plans[0].price[lang]);
  const menuViewer: MenuViewer =
    viewer.kind === "client"
      ? { kind: "client", id: viewer.id, own: viewer.own, forget: viewer.forget }
      : viewer.kind === "staff"
        ? { kind: "staff", waits: waitingLine(lang, viewer.waiting), ownProgram: viewer.ownProgram }
        : { kind: "visitor" };

  return (
    <>
      <a href="#main-content" className="twa-skip-link">
        {t(nav.skipLabel)}
      </a>
      <MarketingNavbar
        navLabel={t(nav.primaryLabel)}
        links={nav.links.map((link) => ({
          href: link.href,
          label: t(link.label),
          title: t(link.title),
          line: marketingTemplate(t(link.line), { price }),
        }))}
        viewer={menuViewer}
        portal={{
          href: PORTAL[viewer.kind],
          label: t(viewer.kind === "staff" ? nav.portal.staff : nav.portal.client),
          initials: viewer.kind === "visitor" ? null : viewer.initials,
        }}
        book={{ href: nav.book.href, label: t(nav.book.label), long: t(hero.primaryCta) }}
        menuWords={{
          label: t(nav.primaryLabel),
          question: t(nav.menuCard.question),
          open: t(nav.menuCard.open),
          signedIn: t(nav.menuCard.staff),
          staff: t(nav.portal.staff),
          ownProgram: t(MARKETING.staff.own),
          whatsApp: t(nav.whatsApp),
          theme: t(nav.themeText),
        }}
        signInWords={{
          title: t(nav.signIn.title),
          text: t(nav.signIn.text),
          notYet: t(nav.signIn.notYet),
          book: t(nav.signIn.book),
          bookHref: nav.book.href,
        }}
      />
      {reveal && <MarketingMotion lang={lang} />}
      {children}
      <MarketingFooter lang={lang} />
    </>
  );
}
