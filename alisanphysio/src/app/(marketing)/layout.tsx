import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { getLang } from "@/lib/i18n-server";
import { MARKETING, marketingText } from "@/lib/marketing-content";
import { pictureMeta } from "@/lib/share-picture";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const description = marketingText(lang, MARKETING.metadata.homeDescription);
  const picture = pictureMeta(`home-${lang}`, BRAND.name);

  return {
    title: marketingText(lang, MARKETING.metadata.homeTitle),
    description,
    icons: { icon: "/favicon.ico" },
    openGraph: {
      type: "website",
      title: marketingText(lang, MARKETING.metadata.homeTitle),
      description,
      siteName: MARKETING.brand.name,
      locale: lang === "tr" ? "tr_TR" : "en_US",
      images: [picture],
    },
    twitter: { card: "summary_large_image", images: [picture] },
  };
}

export default async function MarketingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <div className="twa">{children}</div>;
}
