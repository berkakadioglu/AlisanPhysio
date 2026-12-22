import type { Metadata } from "next";
import { pageTitle } from "@/lib/brand";
import ClientViewHome from "../client-view-home";

export const metadata: Metadata = {
  title: pageTitle("Program"),
};

export default async function ClientViewProgramPage({ params }: { params: Promise<{ id: string; programId: string }> }) {
  const { id, programId } = await params;
  return <ClientViewHome clientId={id} programId={programId} />;
}
