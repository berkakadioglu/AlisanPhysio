import type { Metadata } from "next";
import { getLang } from "@/lib/i18n-server";
import { DEMO_DATA } from "@/lib/demo-data";
import DemoPanel from "./demo-panel";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: DEMO_DATA.metadata.title[lang],
    description: DEMO_DATA.metadata.description[lang],
    alternates: { canonical: "/demo" },
    // Reachable by URL (Alişan can share it) but no longer listed or indexed.
    robots: { index: false, follow: false },
  };
}

export default async function DemoPage() {
  const lang = await getLang();
  return <DemoPanel lang={lang} />;
}
