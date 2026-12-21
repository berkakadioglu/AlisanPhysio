import { t, type Lang } from "@/lib/i18n";
import type { Complaint } from "@/lib/types";

/**
 * What the client wrote to Alişan before pain reports existed. Clients cannot
 * add to it any more; nothing is lost. Not rendered when there is nothing.
 */
export default function ClientNotes({ notes, timeZone, lang }: { notes: Complaint[]; timeZone: string; lang: Lang }) {
  if (notes.length === 0) return null;
  const when = new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-GB", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <section aria-labelledby="sec-notes">
      <div className="mb-4 flex items-center gap-2.5 px-1">
        <h2 id="sec-notes" className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {t(lang, "admin.clientNotes")}
        </h2>
        <span className="rounded-full bg-pill px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">{notes.length}</span>
      </div>
      <ul className="space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="rounded-2xl border border-border bg-surface/60 p-5 shadow-soft">
            <time dateTime={note.created_at} className="text-xs font-medium text-subtle-foreground">
              {when.format(new Date(note.created_at))}
            </time>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">{note.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
