import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The PDF export routes read bundled .ttf font files at runtime with
  // fs/process.cwd(). Next's output file tracing doesn't detect those reads,
  // so include them explicitly or the fonts are missing on Vercel.
  outputFileTracingIncludes: {
    "/admin/export/**": ["./src/lib/pdf/fonts/**"],
    // The private link page's "Save a copy" PDFs (/p/<token>/pdf).
    "/p/**": ["./src/lib/pdf/fonts/**"],
    // The pictures of link previews.
    "/preview/**": ["./src/lib/pdf/fonts/Archivo-ExtraBold.ttf"],
  },
  async redirects() {
    // Screens that went away; the client's home is the program now. Temporary
    // (307), so a browser never holds on to one that should change.
    const gone = (sources: string[], destination: string) =>
      sources.flatMap((source) => [
        { source, destination, permanent: false },
        { source: `${source}/:rest*`, destination, permanent: false },
      ]);
    return [
      // The pricing page became the home page's plans band (with the booking).
      { source: "/pricing", destination: "/#plans", permanent: true },
      // The sample dashboard is gone, but it was linked to: never a 404.
      ...gone(["/demo"], "/"),
      ...gone(
        ["programme", "past", "upcoming", "availability", "profile"].map((page) => `/dashboard/${page}`),
        "/dashboard",
      ),
      ...gone(["/admin/availability"], "/admin"),
      ...gone(
        ["programme", "availability"].map((page) => `/admin/clients/:id/view/${page}`),
        "/admin/clients/:id/view",
      ),
      ...gone(["/admin/clients/:id/view/profile"], "/admin/clients/:id"),
    ];
  },
  // Private programme links: never indexed (also robots.txt + meta), and the
  // token never travels to another site in a Referer header.
  async headers() {
    return [
      {
        source: "/p/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
