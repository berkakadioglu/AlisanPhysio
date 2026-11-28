import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The PDF export routes read bundled .ttf font files at runtime with
  // fs/process.cwd(). Next's output file tracing doesn't detect those reads,
  // so include them explicitly or the fonts are missing on Vercel.
  outputFileTracingIncludes: {
    "/admin/export/**": ["./src/lib/pdf/fonts/**"],
    // The private link page's "Save a copy" PDFs (/p/<token>/pdf).
    "/p/**": ["./src/lib/pdf/fonts/**"],
  },
  // The pricing page became the home page's plans band (with the booking).
  async redirects() {
    return [{ source: "/pricing", destination: "/#plans", permanent: true }];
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
