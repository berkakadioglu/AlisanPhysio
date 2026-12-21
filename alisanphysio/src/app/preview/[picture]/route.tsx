/**
 * The picture in a link's preview, 1200 x 630. Public and without any name:
 * WhatsApp fetches it without a session, for known and unknown usernames alike.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import BrandMark from "@/components/brand-mark";
import { BRAND } from "@/lib/brand";
import { pictureFor, PICTURE_SIZE, type PictureWords } from "@/lib/share-picture";

const KHAKI = "#c2bb93";
const FAINT = "#b0a87e";
const INK = "#111111";

let fonts: Promise<{ name: string; data: Buffer; weight: 800; style: "normal" }[]> | null = null;

/** The file the PDFs use; next.config.ts sends it along to the server. */
function loadFonts() {
  fonts ??= fs
    .readFile(path.join(process.cwd(), "src", "lib", "pdf", "fonts", "Archivo-ExtraBold.ttf"))
    .then((data) => [{ name: "Archivo", data, weight: 800 as const, style: "normal" as const }]);
  return fonts;
}

function Picture({ lines, number }: PictureWords) {
  const longest = Math.max(...lines.map((line) => line.length));
  // Two lines as in the design; a longer sentence is set smaller.
  const size = lines.length > 2 || longest > 13 ? 104 : 148;
  return (
    <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", background: KHAKI, color: INK, fontFamily: "Archivo", fontWeight: 800 }}>
      <div style={{ display: "flex", position: "absolute", right: -34, top: 18, fontSize: 760, lineHeight: 1, letterSpacing: "-0.06em", color: FAINT }}>
        {number ?? <FaintMark />}
      </div>
      <div style={{ display: "flex", alignItems: "center", position: "absolute", left: 72, top: 64 }}>
        <BrandMark size={104} />
        <div style={{ display: "flex", marginLeft: 27, fontSize: 46.3, letterSpacing: "-0.02em" }}>{BRAND.name}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 68, bottom: 62, fontSize: size, lineHeight: 0.98, letterSpacing: "-0.03em" }}>
        {lines.map((line) => (
          <div key={line} style={{ display: "flex", whiteSpace: "nowrap" }}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The mark's own lines, for the pictures that have no month. */
function FaintMark() {
  return (
    <svg width="640" height="640" viewBox="0 0 512 512">
      <path d="M148 424 L256 104 L364 424" fill="none" stroke={FAINT} strokeWidth="70" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="40" y="274" width="432" height="74" fill={KHAKI} />
      <rect x="50" y="292" width="412" height="38" rx="19" fill={FAINT} />
      <rect x="78" y="232" width="44" height="158" rx="15" fill={FAINT} />
      <rect x="390" y="232" width="44" height="158" rx="15" fill={FAINT} />
    </svg>
  );
}

export async function GET(_request: Request, { params }: { params: Promise<{ picture: string }> }) {
  const words = pictureFor((await params).picture);
  if (!words) return new Response("Not found", { status: 404 });
  return new ImageResponse(<Picture {...words} />, {
    ...PICTURE_SIZE,
    fonts: await loadFonts(),
    headers: { "Cache-Control": "public, max-age=86400, s-maxage=2592000" },
  });
}
