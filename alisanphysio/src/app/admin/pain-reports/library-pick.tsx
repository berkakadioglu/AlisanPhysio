"use client";

/** Another exercise from the library, found the way the programme editor finds one. */
import { useEffect, useRef, useState } from "react";
import { foldSearch } from "@/app/admin/editor/dose";
import Still from "@/components/deck/still";
import { sameExercise } from "@/lib/exercise-key";
import { t, type Lang } from "@/lib/i18n";
import { parseYouTubeId } from "@/lib/youtube";
import { loadLibraryChoices, type LibraryChoice } from "./actions";
import { DESK_QUIET } from "../desk-styles";

/** As many as the editor's own list shows. */
const SHOWN_MAX = 40;

export default function LibraryPick({
  lang,
  without,
  busy,
  onPick,
  onCancel,
}: {
  lang: Lang;
  /** The exercise that is being replaced. */
  without: { key: string; name: string };
  busy: boolean;
  onPick: (libraryId: string) => void;
  onCancel: () => void;
}) {
  const [library, setLibrary] = useState<LibraryChoice[] | null | "failed">(null);
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    field.current?.focus({ preventScroll: true });
    loadLibraryChoices()
      .then((rows) => current && setLibrary(rows ?? "failed"))
      .catch(() => current && setLibrary("failed"));
    return () => {
      current = false;
    };
  }, []);

  const q = foldSearch(query);
  const found =
    library === null || library === "failed"
      ? []
      : library
          .filter((e) => !sameExercise(without, { name: e.name, libraryId: e.id }) && (!q || foldSearch(e.name).includes(q)))
          .slice(0, SHOWN_MAX);
  return (
    <div data-twa-pick>
      <input
        ref={field}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t(lang, "reports.search")}
        aria-label={t(lang, "reports.search")}
        className="mb-1.5 h-12 w-full rounded-[13px] bg-pill px-4 text-base font-medium text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-brand"
      />
      <ul aria-busy={library === null || undefined} className="max-h-[420px] min-h-[72px] overflow-y-auto overscroll-contain">
        {found.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPick(e.id)}
              className="flex min-h-[70px] w-full items-center gap-3.5 rounded-[14px] p-2 text-left font-semibold text-foreground transition hover:bg-pill disabled:opacity-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
            >
              <span aria-hidden className="h-[54px] w-[92px] flex-none overflow-hidden rounded-[9px]">
                <Still videoId={parseYouTubeId(e.youtubeUrl)} lazy />
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{e.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {library === "failed" && (
        <p role="alert" className="text-danger">
          {t(lang, "reports.failed")}
        </p>
      )}
      {library !== null && library !== "failed" && found.length === 0 && (
        <p role="status" className="text-muted-foreground">
          {t(lang, "reports.noMatch")}
        </p>
      )}
      <button type="button" onClick={onCancel} className={`${DESK_QUIET} mt-3`}>
        {t(lang, "common.cancel")}
      </button>
    </div>
  );
}
