import Link from "next/link";
import { BRAND_NAME } from "@/lib/constants";
import SharedToggles from "./shared-toggles";

/** The link page's slim header: the wordmark, language and theme. */
export default function SharedHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-2 sm:px-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center font-display text-base font-extrabold tracking-tight text-foreground"
        >
          {BRAND_NAME}
        </Link>
        <SharedToggles />
      </div>
    </header>
  );
}
