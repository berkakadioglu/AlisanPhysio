import { DESK_HEADING } from "@/app/admin/desk-styles";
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
      <h2 id="sec-notes" className={`mb-2.5 ${DESK_HEADING}`}>
        {t(lang, "admin.clientNotes")}
      </h2>
      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="rounded-[18px] bg-pill px-4 py-3">
            <time dateTime={note.created_at} className="text-sm text-muted-foreground">
              {when.format(new Date(note.created_at))}
            </time>
            <p className="mt-0.5 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{note.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
