/**
 * The khaki picture of a client's month: in the preview of a link (WhatsApp)
 * and on top of the sign-in screen. It says which month, never whose: the same
 * for every client and for a name nobody has.
 */
import type { Metadata } from "next";
import { BRAND, pageTitle } from "@/lib/brand";
import { monthSlug, parseMonthSlug, type ClientAddress } from "@/lib/client-address";
import { monthName, t, type Lang } from "@/lib/i18n";

export interface PictureWords {
  /** Two short lines at most: "December" / "program". */
  lines: string[];
  /** Large and faint behind them; null: the mark instead. */
  number: string | null;
}

export function monthPicture(monthStart: string, lang: Lang): PictureWords {
  return {
    lines: t(lang, "preview.month", { month: monthName(monthStart, lang) }).split("\n"),
    number: String(Number(monthStart.slice(5, 7))),
  };
}

export function programPicture(lang: Lang): PictureWords {
  return { lines: t(lang, "preview.program").split("\n"), number: null };
}

export function homePicture(lang: Lang): PictureWords {
  return { lines: t(lang, "preview.home").split("\n"), number: null };
}

/** The words of /preview/<picture>: "december-2026", "program-tr", "home-en"; null for anything else. */
export function pictureFor(slug: string): PictureWords | null {
  const month = parseMonthSlug(slug);
  // One address per picture, so a cache holds each once.
  if (month) return slug === monthSlug(month.monthStart, month.lang) ? monthPicture(month.monthStart, month.lang) : null;
  const other = /^(program|home)-(en|tr)$/.exec(slug);
  if (!other) return null;
  return (other[1] === "home" ? homePicture : programPicture)(other[2] as Lang);
}

export const PICTURE_SIZE = { width: 1200, height: 630 };

export function pictureMeta(slug: string, alt: string) {
  return { url: `/preview/${slug}`, ...PICTURE_SIZE, alt, type: "image/png" };
}

/** What a client's address shows in a chat and in the browser's tab. Never indexed. */
export function clientAddressMetadata(address: ClientAddress, lang: Lang): Metadata {
  const { month } = address;
  const words = month ? monthPicture(month.monthStart, month.lang) : programPicture(lang);
  const title = month
    ? t(month.lang, "preview.title", { month: monthName(month.monthStart, month.lang) })
    : t(lang, "preview.titleAny");
  const picture = pictureMeta(month ? monthSlug(month.monthStart, month.lang) : `program-${lang}`, words.lines.join(" "));
  const description = t(lang, "preview.description");
  return {
    title: pageTitle(words.lines.join(" ")),
    description,
    robots: { index: false, follow: false },
    openGraph: {
      type: "website",
      siteName: BRAND.name,
      locale: lang === "tr" ? "tr_TR" : "en_US",
      title,
      description,
      images: [picture],
    },
    twitter: { card: "summary_large_image", title, description, images: [picture] },
  };
}
