import type { MetadataRoute } from "next";
import { INDEXABLE_PATHS, NOINDEX_PATHS, SITE_URL } from "@/lib/brand";

/**
 * /robots.txt: allow the public pages, keep the app areas out of crawlers.
 * Rules are prefix matches, so "/admin" also covers every /admin/... route.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: [...INDEXABLE_PATHS],
      disallow: [...NOINDEX_PATHS],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
