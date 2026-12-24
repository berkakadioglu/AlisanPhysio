import type { Metadata } from "next";
import { getLang } from "@/lib/i18n-server";
import HomePage from "@/components/home/home-page";
import MarketingSiteFrame from "@/components/marketing-site-frame";
import { getSiteViewer } from "@/lib/site-viewer";

// Set per page, not in the (marketing) layout: metadata merges shallowly, so a
// layout canonical would leak "/" onto every child page that lacks its own.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function MarketingHomePage() {
  const lang = await getLang();
  return (
    <MarketingSiteFrame>
      <HomePage lang={lang} viewer={await getSiteViewer(lang)} />
    </MarketingSiteFrame>
  );
}
