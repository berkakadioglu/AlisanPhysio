"use client";

import { useId, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
import { useI18n } from "@/app/i18n-provider";
import { visibleSourceClients, type SourceClient } from "@/lib/programmes-library";

const emptyNote = "rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground";

/**
 * "From a client's programme": search clients by name, open one to see their
 * programmes newest first, and a pick opens the library editor with
 * ?from=<programme id>. Links only; nothing is written here. Keyboard: Enter
 * in the search opens the first matching client.
 */
export default function ClientProgrammePicker({ clients }: { clients: SourceClient[] }) {
  const { t } = useI18n();
  const uid = useId();
  const searchId = `${uid}-search`;
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { visible, hidden } = visibleSourceClients(clients, query, showAll);

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (visible[0]) setOpenId(visible[0].id);
  }

  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-4">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("pl.clientBody")}</p>
      {clients.length === 0 ? (
        <p className={emptyNote}>{t("pl.noClients")}</p>
      ) : (
        <>
          <label htmlFor={searchId} className="sr-only">
            {t("pl.searchClients")}
          </label>
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40">
            <Search className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder={t("pl.searchClients")}
              autoComplete="off"
              className="min-h-11 w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground sm:text-sm"
            />
          </div>
          {visible.length === 0 ? (
            <p className={emptyNote}>{t("pl.noMatches", { query: query.trim() })}</p>
          ) : (
            <ul className="space-y-1.5">
              {visible.map((client) => {
                const open = openId === client.id;
                const buttonId = `${uid}-client-${client.id}`;
                const listId = `${buttonId}-programmes`;
                return (
                  <li
                    key={client.id}
                    className={`rounded-xl border transition ${open ? "border-brand/40 bg-background" : "border-border"}`}
                  >
                    <button
                      type="button"
                      id={buttonId}
                      aria-expanded={open}
                      aria-controls={open ? listId : undefined}
                      onClick={() => setOpenId(open ? null : client.id)}
                      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">{client.name}</span>
                        <span className="block text-xs text-muted-foreground">{client.detail}</span>
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 flex-none text-muted-foreground transition ${open ? "rotate-180" : ""}`}
                        aria-hidden
                      />
                    </button>
                    {open && (
                      <ul id={listId} aria-labelledby={buttonId} className="space-y-1.5 px-2 pb-2">
                        {client.programmes.map((p) => (
                          <li key={p.id}>
                            <Link
                              href={`/admin/programs/new?from=${p.id}`}
                              className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-surface px-3.5 py-2 transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                                  {p.month}
                                  {p.title && <span className="font-normal text-muted-foreground"> · {p.title}</span>}
                                </span>
                                <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                  {p.summary}
                                </span>
                              </span>
                              <span aria-hidden className="flex-none text-subtle-foreground">
                                →
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="inline-flex min-h-11 items-center rounded-xl px-1 text-sm font-semibold text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              {t("pl.showAll", { n: clients.length })}
            </button>
          )}
        </>
      )}
    </div>
  );
}
