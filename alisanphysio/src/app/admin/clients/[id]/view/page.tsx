import type { Metadata } from "next";
import { pageTitle } from "@/lib/brand";
import ClientViewHome from "./client-view-home";

export const metadata: Metadata = {
  title: pageTitle("Program"),
};

export default async function ClientViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClientViewHome clientId={id} programId={null} />;
}
