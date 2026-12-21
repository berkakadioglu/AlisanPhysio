import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/dashboard/actions";
import { SHEET_BUTTON_MAIN, SHEET_BUTTON_QUIET } from "@/components/sheet";
import { clientAddressPath, parseClientAddress } from "@/lib/client-address";
import { resolveClientAddress } from "@/lib/client-address-server";
import { DASHBOARD_BASE } from "@/lib/client-view";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { clientAddressMetadata, monthPicture, programPicture } from "@/lib/share-picture";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import SignInForm from "./sign-in-form";
import SignInScreen from "./sign-in-screen";

/** The month's word says which language the message was in; without one, the visitor's. */
async function read(segments: string[]) {
  const address = parseClientAddress(segments);
  return address && { address, lang: address.month?.lang ?? (await getLang()) };
}

export async function addressMetadata(segments: string[]): Promise<Metadata> {
  const found = await read(segments);
  return found ? clientAddressMetadata(found.address, found.lang) : {};
}

/**
 * /<username> and /<username>/<month>-<year>. Signed out: always the same
 * screen, whether the name exists or not (nothing is looked up). Signed in:
 * on to the program.
 */
export default async function ClientAddressPage({ segments }: { segments: string[] }) {
  const found = await read(segments);
  if (!found) notFound();
  const { address, lang } = found;

  const [viewer, supabase] = await Promise.all([getViewer(), createClient()]);
  const target = await resolveClientAddress(supabase, viewer, address, new Date());
  if (target.kind === "go") redirect(target.path);
  if (target.kind === "not-found") notFound();

  const words = address.month ? monthPicture(address.month.monthStart, address.month.lang) : programPicture(lang);
  const here = clientAddressPath(address.username, address.month?.monthStart ?? null, lang);

  if (target.kind === "other") {
    return (
      <SignInScreen
        lang={lang}
        words={words}
        title={target.name ? t(lang, "login.signedInAs", { name: target.name }) : t(lang, "login.signedIn")}
        lead={t(lang, "login.otherText")}
      >
        <a href={DASHBOARD_BASE} className={SHEET_BUTTON_MAIN}>
          {t(lang, "login.open")}
        </a>
        <form action={signOut} className="mt-2.5">
          <input type="hidden" name="next" value={here} />
          <button type="submit" className={SHEET_BUTTON_QUIET}>
            {t(lang, "common.signOut")}
          </button>
        </form>
      </SignInScreen>
    );
  }
  return (
    <SignInScreen
      lang={lang}
      words={words}
      title={t(lang, "login.once")}
      lead={
        <>
          <span className="sm:hidden">{t(lang, "login.phone")}</span>
          <span className="hidden sm:inline">{t(lang, "login.device")}</span>
        </>
      }
    >
      <SignInForm lang={lang} username={address.username} next={here} />
    </SignInScreen>
  );
}
