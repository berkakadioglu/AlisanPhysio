import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import SharedHeader from "./shared-header";

/**
 * One page for every link that doesn't open: unknown, switched off or replaced
 * by a new link (HTTP 404). It never says which of the three it was.
 */
export default async function SharedProgrammeNotFound() {
  const lang = await getLang();
  return (
    <div className="min-h-screen w-full bg-background">
      <SharedHeader />
      <main id="main-content" className="mx-auto max-w-2xl px-5 py-16 sm:px-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">{t(lang, "view.eyebrow")}</p>
        <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight tracking-tight text-foreground" data-twa-gone>
          {t(lang, "view.gone")}
        </h1>
      </main>
    </div>
  );
}
