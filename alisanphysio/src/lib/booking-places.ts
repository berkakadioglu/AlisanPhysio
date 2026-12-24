/**
 * "Where are you?" in the free-call booking: a city is asked for, a time zone
 * is meant. Most visitors are in Istanbul or Toronto; the others get their
 * device's own zone first, then nine cities, then every zone there is. Pure.
 */
import type { Lang } from "@/lib/i18n";

export interface Place {
  zone: string;
  /** The city as the visitor's language writes it. */
  name: string;
}

type City = { zone: string; en: string; tr?: string };

const FIRST: readonly City[] = [
  { zone: "Europe/Istanbul", en: "Istanbul", tr: "İstanbul" },
  { zone: "America/Toronto", en: "Toronto" },
];
const OTHERS: readonly City[] = [
  { zone: "America/Vancouver", en: "Vancouver" },
  { zone: "America/Edmonton", en: "Calgary" },
  { zone: "America/Toronto", en: "Montréal", tr: "Montreal" },
  { zone: "America/New_York", en: "New York" },
  { zone: "Europe/London", en: "London", tr: "Londra" },
  { zone: "Europe/Berlin", en: "Berlin" },
  { zone: "Europe/Amsterdam", en: "Amsterdam" },
  { zone: "Asia/Dubai", en: "Dubai" },
  { zone: "Australia/Sydney", en: "Sydney", tr: "Sidney" },
];

const placeOf = (lang: Lang) => (city: City): Place => ({ zone: city.zone, name: (lang === "tr" && city.tr) || city.en });

/** The two large buttons. */
export const firstPlaces = (lang: Lang): Place[] => FIRST.map(placeOf(lang));
/** The nine under "Somewhere else". */
export const otherPlaces = (lang: Lang): Place[] => OTHERS.map(placeOf(lang));

/** "America/Argentina/Buenos_Aires" → "Buenos Aires"; a city of ours as the language writes it. */
export function placeName(zone: string, lang: Lang): string {
  const known = [...FIRST, ...OTHERS].find((city) => city.zone === zone);
  return known ? placeOf(lang)(known).name : (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

/** Where the device is, for "Somewhere else"; null when that is one of the two large buttons, or not known. */
export function devicePlace(zone: string | null, lang: Lang): Place | null {
  return !zone || FIRST.some((city) => city.zone === zone) ? null : { zone, name: placeName(zone, lang) };
}
