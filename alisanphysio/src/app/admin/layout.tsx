import type { Metadata } from "next";
import StudioCredit from "@/components/studio-credit";
import { getLang } from "@/lib/i18n-server";

// Inherited by every /admin page (their metadata only sets a title).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <div className="admin-shell">
      {children}
      <footer className="studio-shell-footer mx-auto w-full max-w-6xl px-5 sm:px-8">
        <StudioCredit lang={lang} />
      </footer>
    </div>
  );
}
