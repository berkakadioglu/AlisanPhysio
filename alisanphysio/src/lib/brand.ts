export const BRAND = {
  name: "Train with Alisan",
  shortName: "TWA",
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

/** Public pages that search engines may index (sitemap + canonical links). */
export const INDEXABLE_PATHS = [
  "/",
  "/pricing",
  "/assessment",
  "/fms",
  "/demo",
] as const;

/** Areas that must never be indexed (robots.txt Disallow + noindex meta). */
export const NOINDEX_PATHS = ["/admin", "/dashboard", "/login"] as const;
