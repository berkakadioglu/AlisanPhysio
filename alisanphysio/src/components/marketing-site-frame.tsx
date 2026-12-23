import { getLang } from "@/lib/i18n-server";
import { getViewer } from "@/lib/viewer";
import { MARKETING, marketingText } from "@/lib/marketing-content";
import { portalPathForRole } from "@/lib/route-access";
import MarketingFooter from "@/components/marketing-footer";
import MarketingMotion from "@/components/marketing-motion";
import MarketingNavbar from "@/components/marketing-navbar";

/** Auth-aware chrome used only by the live marketing pages, never /demo. */
export default async function MarketingSiteFrame({
  children,
  reveal = false,
}: Readonly<{
  children: React.ReactNode;
  /** The page reveals parts of itself on scroll (data-twa-reveal). */
  reveal?: boolean;
}>) {
  const { nav } = MARKETING;
  const [lang, viewer] = await Promise.all([getLang(), getViewer()]);
  const isStaff = viewer?.role === "admin" || viewer?.role === "manager";
  const portalHref = portalPathForRole(viewer?.role, Boolean(viewer));
  const portalLabel = viewer
    ? marketingText(
        lang,
        isStaff ? nav.portal.staff : nav.portal.client,
      )
    : marketingText(lang, nav.portal.anonymous);

  return (
    <>
      <a href="#main-content" className="twa-skip-link">
        {marketingText(lang, nav.skipLabel)}
      </a>
      <MarketingNavbar
        navLabel={marketingText(lang, nav.primaryLabel)}
        links={nav.links.map((link) => ({ href: link.href, label: marketingText(lang, link.label) }))}
        portal={{ href: portalHref, label: portalLabel }}
        book={{ href: nav.book.href, label: marketingText(lang, nav.book.label) }}
        themeText={marketingText(lang, nav.themeText)}
      />
      {reveal && <MarketingMotion lang={lang} />}
      {children}
      <MarketingFooter lang={lang} />
    </>
  );
}

