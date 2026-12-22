"use client";

/** Alişan's home: one month's programs as covers. What is not written yet stands on top. */
import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { foldSearch } from "@/app/admin/editor/dose";
import LinkPulse from "@/components/client-home/link-pulse";
import { monthShort, t, type Lang } from "@/lib/i18n";
import { coverText, monthValue, newProgramHref, shelfLine, shelfMonths, type Cover } from "@/lib/shelf";
import type { ShelfPage } from "@/lib/shelf-data";
import { monthName } from "@/lib/week";
import { youtubeThumb } from "@/lib/youtube";
import NewClientModal from "../new-client-modal";
import { useLanding } from "./use-landing";
import styles from "./shelf.module.css";

/** Search results at once; a few more letters find the rest. */
const FOUND_MAX = 30;
const TAP = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const HEADING = "mb-3 mt-7 font-display text-xl font-extrabold leading-tight tracking-tight text-foreground";

/** A sentence about somebody, their name in bold. */
function Named({ text, name }: { text: string; name: string }) {
  const [before, after = ""] = text.split("{name}");
  return (
    <span>
      {before}
      <b className="font-bold">{name}</b>
      {after}
    </span>
  );
}

export default function ShelfView({
  lang,
  page,
  chosen,
  usernames,
}: {
  lang: Lang;
  page: ShelfPage;
  chosen: boolean;
  usernames: boolean;
}) {
  const { month, today, shelf } = page;
  const [adding, setAdding] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Which way the month went, for the slide.
  const [shown, setShown] = useState({ month, from: 0 });
  if (shown.month !== month) setShown({ month, from: month > shown.month ? 34 : -34 });
  useLanding({ root, month, chosen, written: page.written });

  const name = monthName(lang, month);
  const cover = (c: Cover, i: number, hero = false) => (
    <CoverCard
      key={c.id}
      lang={lang}
      cover={c}
      index={i}
      hero={hero}
      past={shelf.past}
      label={hero ? t(lang, "shelf.writeMonth", { month: name }) : t(lang, "shelf.write")}
      month={month}
    />
  );
  const writing = !shelf.past && shelf.todo.length > 0;

  return (
    <div ref={root} data-twa-shelf={monthValue(month)}>
      <div className="mb-5 flex flex-wrap items-end gap-x-5 gap-y-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[40px] font-extrabold leading-none tracking-[-0.02em] text-foreground sm:text-[46px]">{name}</h1>
          <p className="mt-2 min-h-6 text-[16.5px] leading-6 text-muted-foreground" data-twa-shelf-line>
            {shelfLine(lang, { month, ...shelf })}
          </p>
        </div>
        <nav
          aria-label={t(lang, "shelf.months")}
          className="order-3 flex w-full gap-1 rounded-[15px] bg-pill p-1 md:order-none md:w-auto"
          data-twa-months
        >
          {shelfMonths(today).map((m) => (
            <Link
              key={m}
              href={`/admin?month=${monthValue(m)}`}
              scroll={false}
              aria-current={m === month ? "page" : undefined}
              aria-label={monthName(lang, m)}
              className={`flex min-h-11 flex-1 items-center justify-center rounded-[11px] px-4 text-[15.5px] font-semibold transition ${TAP} ${
                m === month ? "bg-brand-solid text-brand-solid-fg" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LinkPulse>{monthShort(lang, m)}</LinkPulse>
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={`min-h-[52px] flex-none rounded-[15px] bg-pill px-4 text-[15px] font-bold text-foreground transition active:scale-[.98] motion-reduce:transform-none ${TAP}`}
        >
          {t(lang, "admin.newClient")}
        </button>
      </div>

      {page.pain.length + page.quiet.length > 0 && (
        <ul className="-mt-1 mb-5 flex flex-wrap gap-2" data-twa-strip>
          {page.pain.map((r) => (
            <Note key={r.id} href={`/admin/pain-reports?report=${r.id}`} person={page.people.find((p) => p.id === r.clientId)}>
              <Named text={t(lang, "shelf.pain", { name: "{name}", exercise: r.exercise })} name={firstName(r.name)} />
            </Note>
          ))}
          {page.quiet.map((c) => (
            <Note key={c.id} href={`/admin/clients/${c.id}`} person={page.people.find((p) => p.id === c.id)}>
              <Named text={t(lang, "shelf.quiet", { name: "{name}", n: c.days })} name={firstName(c.name)} />
            </Note>
          ))}
        </ul>
      )}

      <div key={month} className={shown.from ? styles.slide : undefined} style={{ "--from": `${shown.from}px` } as CSSProperties}>
        {writing && <div className={styles.grid} data-twa-todo-shelf>{shelf.todo.map((c, i) => cover(c, i, i === 0))}</div>}
        {shelf.ready.length > 0 && (
          <section aria-label={writing ? undefined : name}>
            {writing && <h2 className={HEADING}>{t(lang, "shelf.ready")}</h2>}
            <div className={writing ? `${styles.grid} ${styles.small}` : styles.grid} data-twa-ready-shelf>
              {shelf.ready.map((c, i) => cover(c, i + (writing ? shelf.todo.length : 0)))}
            </div>
          </section>
        )}
        {shelf.past && shelf.todo.length > 0 && (
          <section>
            <h2 className={HEADING}>{t(lang, "shelf.noProgramIn", { month: name })}</h2>
            <div className={`${styles.grid} ${styles.small}`}>{shelf.todo.map((c, i) => cover(c, i + shelf.ready.length))}</div>
          </section>
        )}
      </div>

      <Others lang={lang} page={page} />

      {adding && <NewClientModal defaultLang={lang} usernames={usernames} onClose={() => setAdding(false)} />}
    </div>
  );
}

const firstName = (name: string) => (name.includes("@") ? name : name.split(/\s+/)[0]);

function Note({ href, person, children }: { href: string; person?: ShelfPage["people"][number]; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className={`flex min-h-11 items-center gap-2.5 rounded-[22px] bg-brand-tint py-1 pl-1.5 pr-4 text-[15px] leading-snug text-foreground ${TAP}`}
      >
        <Initials text={person?.initials ?? ""} />
        {children}
      </Link>
    </li>
  );
}

function Initials({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="grid size-[34px] flex-none place-items-center rounded-full bg-[var(--bubble-own)] font-display text-[13px] font-extrabold leading-none text-foreground"
    >
      {text}
    </span>
  );
}

function CoverCard({
  lang,
  cover,
  index,
  hero,
  past,
  label,
  month,
}: {
  lang: Lang;
  cover: Cover;
  index: number;
  hero: boolean;
  past: boolean;
  label: string;
  month: string;
}) {
  const empty = cover.programId === null;
  return (
    <div
      className={`${styles.cover} ${hero ? styles.hero : ""}`}
      style={{ "--i": index } as CSSProperties}
      data-twa-cover={cover.id}
      data-twa-empty={empty || undefined}
      data-twa-todo={(empty && !past) || undefined}
    >
      {cover.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={youtubeThumb(cover.picture)} alt="" className={styles.picture} draggable={false} />
      ) : (
        <span aria-hidden className={styles.initials}>
          {cover.initials}
        </span>
      )}
      <span aria-hidden className={`twa-card-shade ${styles.shade}`} />
      <Link href={`/admin/clients/${cover.id}`} className={styles.open}>
        <span className={styles.name}>{cover.name}</span>
        <span className={styles.line}>{coverText(lang, cover, { hero, past })}</span>
      </Link>
      {empty && !past && (
        <Link
          href={newProgramHref(cover.id, month)}
          aria-label={t(lang, "shelf.writeFor", { month: monthName(lang, month), name: cover.name })}
          className={styles.write}
          data-twa-write
        >
          <LinkPulse>{label}</LinkPulse>
        </Link>
      )}
    </div>
  );
}

/** Everybody who is not on the shelf, small; the search looks through all of them. */
function Others({ lang, page }: { lang: Lang; page: ShelfPage }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(page.people.map((p) => [p.id, p])), [page.people]);
  const q = foldSearch(query);
  const list = q
    ? page.people.filter((p) => foldSearch(p.name).includes(q) || foldSearch(p.email).includes(q)).slice(0, FOUND_MAX)
    : page.shelf.others.flatMap((other) => byId.get(other) ?? []);
  if (page.people.length === 0) return <p className="mt-6 text-muted-foreground">{t(lang, "admin.noClients")}</p>;
  return (
    <section aria-labelledby={`${id}-title`} data-twa-others>
      <div className="mb-3 mt-9 flex flex-wrap items-center gap-x-5 gap-y-3">
        <h2 id={`${id}-title`} className="flex-1 font-display text-xl font-extrabold leading-tight tracking-tight text-foreground">
          {t(lang, "shelf.others")}
        </h2>
        <label className="flex h-12 w-full items-center gap-2.5 rounded-[14px] bg-pill px-4 focus-within:outline-2 focus-within:outline-brand sm:w-[300px]">
          <Search aria-hidden className="size-[18px] flex-none text-muted-foreground" />
          <span className="sr-only">{t(lang, "shelf.search")}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(lang, "shelf.search")}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => (
          <li key={p.id} className="flex items-center gap-1 border-t border-border">
            <Link
              href={`/admin/clients/${p.id}${p.named ? "" : "?manage=1"}`}
              className={`flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-lg ${TAP}`}
            >
              <Initials text={p.initials} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-foreground">{p.name}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {p.role === "client" ? (p.named ? p.email : t(lang, "admin.addName")) : t(lang, `role.${p.role}`)}
                </span>
              </span>
            </Link>
            <Link
              href={newProgramHref(p.id, page.shelf.past ? null : page.month)}
              aria-label={t(lang, "shelf.writeNew", { name: p.name })}
              className={`flex min-h-11 flex-none items-center rounded-xl px-3 text-[15px] font-bold text-brand ${TAP}`}
            >
              {t(lang, "shelf.write")}
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && q && (
        <p role="status" className="text-muted-foreground">
          {t(lang, "shelf.noMatch")}
        </p>
      )}
    </section>
  );
}
