import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

/**
 * /manifest.webmanifest: the name and icons a phone uses when the site is put
 * on the home screen. `display: "browser"`: it stays a web page (links from
 * WhatsApp and the PDFs behave as in the browser). The colours are the dark
 * theme's --background; a manifest cannot read CSS variables.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.homeScreenName,
    start_url: "/dashboard",
    display: "browser",
    background_color: "#111111",
    theme_color: "#111111",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
