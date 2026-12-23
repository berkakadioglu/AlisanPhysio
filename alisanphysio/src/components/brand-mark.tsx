/** The app's icon, an A lifting a barbell (same drawing as src/app/icon.svg). Also drawn inside the preview pictures. */
export default function BrandMark({ size, radius = 112 }: { size: number; radius?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <rect width="512" height="512" rx={radius} fill="#141412" />
      <path d="M148 424 L256 104 L364 424" fill="none" stroke="#F4F3EF" strokeWidth="70" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="52" y="274" width="408" height="74" fill="#141412" />
      <rect x="50" y="292" width="412" height="38" rx="19" fill="#C2BB93" />
      <rect x="78" y="232" width="44" height="158" rx="15" fill="#C2BB93" />
      <rect x="390" y="232" width="44" height="158" rx="15" fill="#C2BB93" />
    </svg>
  );
}

/** The mark without its tile, for a khaki field: the letter in ink, the barbell in bone. */
export function BareMark() {
  return (
    <svg viewBox="40 60 432 410" aria-hidden="true">
      <path d="M148 424 L256 104 L364 424" fill="none" stroke="#141412" strokeWidth="70" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="44" y="274" width="424" height="74" fill="#C2BB93" />
      <rect x="50" y="292" width="412" height="38" rx="19" fill="#F4F3EF" />
      <rect x="78" y="232" width="44" height="158" rx="15" fill="#F4F3EF" />
      <rect x="390" y="232" width="44" height="158" rx="15" fill="#F4F3EF" />
    </svg>
  );
}
