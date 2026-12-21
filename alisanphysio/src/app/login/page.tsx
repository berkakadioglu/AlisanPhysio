import type { Metadata } from "next";
import LanguageToggle from "@/app/language-toggle";
import ThemeToggle from "@/app/theme-toggle";
import SignInForm from "@/components/sign-in/sign-in-form";
import SignInScreen from "@/components/sign-in/sign-in-screen";
import { pageTitle } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { safeNextPath } from "@/lib/next-path";
import { programPicture } from "@/lib/share-picture";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: pageTitle(t(await getLang(), "title.signIn")),
    robots: { index: false, follow: false },
  };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const [lang, { next }] = await Promise.all([getLang(), searchParams]);
  return (
    <SignInScreen
      lang={lang}
      words={programPicture(lang)}
      title={t(lang, "title.signIn")}
      lead={t(lang, "login.device")}
      tools={
        <>
          <ThemeToggle />
          <LanguageToggle />
        </>
      }
    >
      <SignInForm lang={lang} next={safeNextPath(next)} />
    </SignInScreen>
  );
}
