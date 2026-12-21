import { BRAND } from "@/lib/brand";

/** Backwards-compatible aliases; BRAND remains the single source of truth. */
export const BRAND_NAME = BRAND.name;
export const BRAND_TAGLINE = BRAND.tagline.en;

/** Author shown on exported PDF documents (cover + footer). */
export const PDF_AUTHOR = "Alisan";

/** Where users land after a successful login. */
export const AFTER_LOGIN_PATH = "/dashboard";
/** Public routes that do not require authentication. */
export const PUBLIC_PATHS = [
  "/",
  "/demo",
  "/assessment",
  "/fms",
  "/privacy",
  "/login",
  // Private programme links (/p/<token>) and their PDFs: no login by design.
  "/p",
  // Pictures for link previews: WhatsApp fetches them without a session.
  "/preview",
] as const;
