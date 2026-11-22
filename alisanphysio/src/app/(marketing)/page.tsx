import type { Metadata } from "next";
import { getLang } from "@/lib/i18n-server";
import MarketingHome from "@/components/marketing-home";
import MarketingSiteFrame from "@/components/marketing-site-frame";

// Set per page, not in the (marketing) layout: metadata merges shallowly, so a
// layout canonical would leak "/" onto every child page that lacks its own.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function MarketingHomePage() {
  const lang = await getLang();
  return (
    <MarketingSiteFrame>
      <MarketingHome lang={lang} />
    </MarketingSiteFrame>
  );
}
