export const BRAND = {
  name: "Train with Alisan",
  shortName: "TWA",
  /** The name under the icon on a phone's home screen. */
  homeScreenName: "Alisan",
  trainerName: "Alişan Alpdoğan",
  tagline: {
    en: "Personal training and physiotherapy, built around you.",
    tr: "Size özel kişisel antrenman ve fizyoterapi.",
  },
} as const;

/**
 * Canonical public origin (no trailing slash). Drives metadataBase, canonical
 * links, the sitemap and robots.txt. https://alisanphysio.vercel.app still
 * serves the site as a secondary address; canonicals point search engines here.
 */
export const SITE_URL = "https://www.trainwithalisan.com";

/** In front of the addresses clients get (short: it redirects to www). */
export const CLIENT_LINK_ORIGIN = "https://trainwithalisan.com";

/** A browser tab title: "<Page> | Train with Alisan". */
export function pageTitle(page: string): string {
  return `${page} | ${BRAND.name}`;
}

/**
 * Alişan's WhatsApp number for the client's "Tell Alişan" (after a workout)
 * and "Message Alişan" (Does it hurt?) buttons: digits only, international,
 * no "+" or spaces (e.g. "905xxxxxxxxx"). EMPTY until Alişan confirms the
 * number: while empty (or not 8-15 digits) those buttons are not rendered.
 */
export const COACH_WHATSAPP: string = "";

/** https://wa.me/<digits>?text=<encoded> (no text: just the chat), or null when no valid number is set. */
export function coachWhatsAppUrl(text: string, number: string = COACH_WHATSAPP): string | null {
  const digits = number.trim();
  if (!/^\d{8,15}$/.test(digits)) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/**
 * Public pages that search engines may index (sitemap + canonical links).
 * /demo is not here: it stays reachable by URL but is noindex.
 */
export const INDEXABLE_PATHS = [
  "/",
  "/assessment",
  "/fms",
  "/privacy",
] as const;

/**
 * Social profiles shown as links in the public footer. A link with an empty
 * URL is not rendered at all (no "coming soon" chips).
 */
export const SOCIAL_LINKS: { instagram: string; youtube: string; whatsapp: string } = {
  instagram: "",
  youtube: "",
  whatsapp: "",
};

/**
 * Where visitors send privacy and deletion requests (an email address). Empty
 * until Alişan picks one: the privacy page then explains how to ask without
 * naming an address.
 */
export const PRIVACY_CONTACT: string = "";

/**
 * Areas that must never be indexed (robots.txt Disallow + noindex meta).
 * "/p/" is the private programme links (/p/<token>): noindex, and never listed.
 */
export const NOINDEX_PATHS = ["/admin", "/dashboard", "/login", "/p/"] as const;

/**
 * The share token of ONE catalogue programme Alişan chose as the public sample
 * (its private link must be switched on in the share dialog). While empty, the
 * home page's plan band shows no "See a sample program" link at all.
 */
export const PUBLIC_SAMPLE_TOKEN: string = "";
