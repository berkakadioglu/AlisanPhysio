/**
 * The WhatsApp message on the home page: what a client's link looks like this
 * month. The words and the picture are the real preview's (lib/share-picture.ts),
 * the address is an example that belongs to nobody.
 */
import { CLIENT_LINK_ORIGIN } from "@/lib/brand";
import { clientAddressPath } from "@/lib/client-address";
import { monthName, t, type Lang } from "@/lib/i18n";
import { thisMonthISO } from "@/lib/month";
import { monthPicture, type PictureWords } from "@/lib/share-picture";

export interface MonthMessage {
  picture: PictureWords;
  title: string;
  description: string;
  address: string;
}

/** The month is the one it is for Alişan now, in Istanbul. */
export function monthMessage(lang: Lang, exampleName: string, now = new Date()): MonthMessage {
  const month = thisMonthISO(now);
  return {
    picture: monthPicture(month, lang),
    title: t(lang, "preview.title", { month: monthName(month, lang) }),
    description: t(lang, "preview.description"),
    address: `${CLIENT_LINK_ORIGIN.replace("https://", "")}${clientAddressPath(exampleName, month, lang)}`,
  };
}
