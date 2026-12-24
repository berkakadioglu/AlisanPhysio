# AlisanPhysio (Train with Alisan)

A coaching platform for a physiotherapist / personal trainer (Alişan): a public
bilingual marketing site, the client's program (one page like a chat, workouts
one exercise per screen, progress, nutrition) and a staff area where the coach authors programmes,
nutrition plans and reusable content. The app lives in the `alisanphysio/`
subdirectory — run all commands from there.

> Note: `alisanphysio/AGENTS.md` warns that this is **Next.js 16** with breaking
> changes vs. older versions — read `node_modules/next/dist/docs/` before writing
> framework code and heed deprecation notices.

## Stack & layout

- **Next.js 16** (App Router, TypeScript, React 19) + **Supabase** (auth +
  Postgres with RLS) + **Tailwind v4**. Deployed on Vercel (root directory =
  `alisanphysio/`) at https://www.trainwithalisan.com (apex redirects to www).
  The old
  https://alisanphysio.vercel.app still works as a secondary address. The
  canonical origin lives in one constant, `SITE_URL` in `lib/brand.ts`.
- Rendered class names, ids and data attributes on the public site never
  contain `marketing` (ad-block cosmetic filters hide `.marketing-container`
  and similar) nor ad/ads/banner/promo/sponsor/popup/advert. Classes in
  `globals.css` use the `twa-` prefix; the home page, header and footer use CSS
  modules (`components/home/*.module.css`, whose file name ends up in the class).
  `tests/public-dom-names.test.cjs` enforces this for both.
- Key dirs (under `alisanphysio/src`):
  - `app/(marketing)` — public site: the home page (hero with a phone to try,
    his name, "Your month with Alişan" `#month`, `#coach`, `#plans` with the
    free-call booking inline at `#book`, `#faq`, closing; `/pricing` permanently
    redirects to `/#plans`), the standalone free-call
    page `/fms` (same `components/free-call-booking.tsx`) and the assessment
    request form. `/demo` is gone but linked to from outside: `next.config.ts`
    sends it and everything under it to `/`, it must never be a 404.
  - `app/[username]` and `app/[username]/[month]` — a client's own address
    (`trainwithalisan.com/deniz-celik/december-2026`): signed out it is the
    sign-in page, signed in it leads to the program. It answers the same for a
    name nobody has. `app/preview` draws the pictures of link previews.
    `app/p/[token]` is the private link without an account.
  - `app/dashboard` — the client: `page.tsx` = this month's program,
    `[programId]` = another month, `?day=N` = that day's workout; `progress`,
    `nutrition`, the monthly `review`, and `records` (POST: finished workouts,
    the daily routine and pain reports arrive here; GET: "are you there?"). There is no overview, schedule or profile
    page; old addresses redirect in `next.config.ts`.
  - `app/admin` — staff area: the month shelf (`page.tsx`: who still needs a
    program for the month), client page (`clients/[id]`: the month on the left,
    the person on the right, incl. nutrition editor and read-only **view-as-client** at `clients/[id]/view/*`), `pain-reports/`,
    programmes (catalogue programmes + **Saved days**, under `programs/`),
    exercise library, food library, `requests/` and `fms/` (one header entry,
    two tabs; `fms/` = the free calls), and PDF export route handlers (`export/`). `admin/templates/*`
    only redirects: Day Templates became the Saved days tab of Programmes.
  - `components` — `home/` (the public home page and the styles of the public
    header and footer), `site/` (what depends on who looks: the sign-in panel, the
    phone's menu, a client's program strip, staff's strip, the booking bar),
    `client-home/` (chat, tabs, the menu, every program), `daily/` (the daily
    routine: strip, sheet, ticks), `programme-view/`
    (days; `use-programme.ts` is shared by the home and `/p`), `deck/` (the
    workout), `workout/` (the phone's storage, outbox), `pain/`, `progress/`,
    `training/` (month and week rows, both sides), `sheet.tsx` (every sheet).
  - `lib` — Supabase clients (incl. a **server-only service-role** admin client
    in `supabase/admin.ts`), `i18n.ts` (a `t()` helper + `en`/`tr` catalogs),
    `i18n-server.ts` (`getLang()`), `admin-auth.ts` (`requireStaff` /
    `requireAdmin`), `rich-text.ts` (Markdown-subset coaching text),
    `scheduling.ts` (IANA time-zone maths), `pdf/` (react-pdf export),
    `saved-days.ts`, `templates.ts`, `catalog-programs.ts`, `nutrition*.ts`,
    `types.ts`; and, pure and tested without a browser: `figure.ts` (the drawn
    exercises of the home page), `home-phone.ts` (its demo phone, unrelated to
    the real workout), `home-month.ts` (its WhatsApp card), `workout.ts` +
    `workout-keep.ts` (a running workout, and what happens to it when the
    program changes, or the account knows something else), `pager.ts` (what a
    swipe means), `video-start.ts` (when a video starts by itself),
    `workout-days.ts` (which days are workouts), `daily.ts` (the daily routine),
    `dose.ts` + `text-dose.ts` (what a dose says), `save-state.ts`,
    `site-program.ts` and `site-staff.ts` (what the public site says to a client
    and to staff; `site-viewer.ts` reads it), `calls.ts` + `booking-places.ts`
    (the free call, both sides), `records.ts`, `adjustments.ts`, `pain*.ts`, `shelf.ts`,
    `program-home.ts`, `progress.ts`, `sign-in.ts`, `client-address.ts`,
    `month-programs.ts` (which program is a month's). The
    matching `*-data.ts` files do the queries.
  - `proxy.ts` — the route guard / middleware. **Lives at `src/proxy.ts`** (not
    the repo root) — Next 16 silently ignores it elsewhere. Two gates: signing
    in, and staff only for `/admin`.
  - `app/globals.css` — design tokens (CSS variables) that are the single source
    of truth for all colors and drive both light and dark modes.
- `supabase/migrations` holds `0001`–`0028` (0024 usernames, 0025 training
  records, pain reports, adjustments, 0027 the copy of an unfinished workout,
  0028 the daily routine, invitations to free calls); `supabase/seed_*.sql` are manual
  seed files. **Migrations are hand-run in order** by the maintainer in the
  Supabase SQL editor. Write new ones as numbered files and say exactly what to
  run — do not attempt to apply them yourself.
- Tests: `node --test "tests/*.test.cjs"` (Node's built-in runner; `tests/load-ts.cjs`
  transpiles TS on the fly). No database or network needed.
- Environment variables are listed in `alisanphysio/.env.example`.

## What already exists and works (extend, don't rebuild)

- **Auth + roles** in `profiles.role`: `admin` | `manager` | `client`. DB helpers
  `is_admin()` and `is_staff()` (= admin OR manager). The **`manager` role exists
  in the DB + RLS but is HIDDEN from the UI** (feature postponed) — don't
  re-surface it.
- **RLS everywhere**, isolating client data: a client reads only their own rows;
  staff get broad access via `is_staff()`. This is the security core.
- **Public site:** EN/TR home page (free 30-minute call booked inline, one
  question at a time: where, when, who; no account, visitor's time zone), `/fms` and the assessment request form. All words live in
  `lib/marketing-content.ts`, the price once in `MARKETING.pricing`. The
  exercises are drawn on purpose: no YouTube stills there. Content Alişan has
  not delivered (intro video `hero.videoId`, portrait, his approach) is empty and
  does not render; the mark stands in. One palette for all public pages: the
  `--twa-*` tokens in `globals.css`. Public copy: no em dashes, titles "<Page> |
  Train with Alisan" (home: exactly "Train with Alisan"), Turkish uses "sen" and
  "görüşme", never "registered" or "licensed" (`tests/public-copy.test.cjs`).
- **Public header:** the khaki pill "My program" is always visible. Signed out it
  opens the sign-in panel (without the script a link to `/login`), a client's
  leads to `/dashboard`, staff's says "Staff area" / "Yönetim". Staff see the page
  as visitors do, with what waits for them on top (programs to write, new pain
  reports, upcoming calls: counted for staff only). A signed-in client stays on `/`
  (no redirect) and sees their program first: a strip, and the hero's and the
  last button open it; no price in the hero, no "Book a call", no booking bar.
  The pages are made for every request (never cache them), and what only a
  client or a tap needs (sign-in form, the phone's records) is loaded then.
- **Client side:** the program as a chat with Alişan (his note, his messages,
  the days, the daily routine on top, every program behind "Programs"), a menu
  as the last tab of every page, workouts one exercise per screen (one video
  player, sets, timers, "Hurts?", "Ask Alişan"), Progress about showing up (never streaks,
  scores or percentages) with body measurements in a sheet, optional nutrition
  (per-client toggle), a monthly review in the month's last seven days. The
  client side says "program" in English and "sen" in Turkish; sessions are
  arranged on WhatsApp, not in the app.
- **Staff side:** the shelf of the month, create/manage/delete clients (name,
  username, email, height, language, password reset, a sign-in message to copy),
  pain reports with an answer, skipping or changing one exercise of a running
  program without touching the program itself, author programmes for ANY user
  (`programs.client_id` can be any profile — staff have "Personal Exercises" for
  themselves), a programme editor (Month → Day → Exercise, category-grouped
  exercise search, drag-and-drop ordering, copy-from-previous-month, month
  select, unsaved-changes guard, library sync), saved days (insert into a
  programme, update from a programme day), catalogue programmes (copied into a
  client's month), an exercise library with multi-category support, a food
  library, a per-client nutrition plan editor, PDF export (one A4 PDF; old links
  to a phone version give it too), assessment requests, the free calls
  (invitation through Google Calendar, moving, cancelling, when he is free), and
  view-as-client. The programme editor is
  exactly as Alişan wants it: don't redesign it.
- The scheduling and availability tables are still in the database and unused.
- **Notifications**, full **TR/EN i18n** (default EN, header toggle, `profiles.language`), and full
  **dark mode** (token-driven, system-preference default + header toggle).
- **Theme:** "mono + khaki" — black / white / warm-grey base (bone canvas
  `#F4F3EF`, white cards; near-black in dark mode), solid ink buttons
  (`--brand-solid`, off-white in dark mode, text via `--brand-solid-fg`) and
  khaki (`#5C5A3B` light / `#C2BB93` dark) as the single accent, used only for
  doses, play buttons, labels/eyebrows, links, the notes box and active states.
  No green. Archivo (headings) + Inter (body) — all via CSS variables in
  `globals.css` so light + dark both work.

## Rules to follow throughout

- **Never weaken RLS.** A client must only ever read their own data. When adding
  tables, mirror the existing RLS patterns and verify cross-user isolation with a
  real client token. Because staff can read every row, client-facing
  self-queries must filter by the signed-in user explicitly, not rely on RLS.
- **Keep the service-role key server-only.** It is used only in server code:
  admin-gated actions (creating auth users, changing client emails, password
  resets, deletes), the public assessment / FMS booking actions, which
  validate input before inserting, and signing in (`login/actions.ts`: finds
  the email behind a username and counts wrong passwords; its answer must stay
  the same for a name nobody has). Never expose it to the browser.
- **The session belongs to the server.** Signing in is a server action and only
  `proxy.ts` renews a session, so its cookies are httpOnly and last (Safari
  deletes a script's cookies after 7 days). No Supabase client in the browser.
- **A month can have more than one program** (0026). The newest one written
  (`created_at`) that has exercises is that month's program, everywhere; the one
  before it keeps its records and says until when it ran. Only
  `lib/month-programs.ts` decides that: never pick a program by its month
  elsewhere. No index stops a second one any more, so `saveProgram` refuses a
  taken month unless the call says "second" or "replace" and names the program
  it was told about.
- **Ids change on save.** Saving a program deletes and rewrites its days and
  exercises, so nothing that lasts may point at `program_days.id` or
  `exercises.id`. Records, adjustments and pain reports use the program id, the
  day's title and number, and the exercise's key (`lib/exercise-key.ts`) + name.
- **Records are on the phone first.** A tick is saved in the phone's storage at
  once and the storage is the truth (another tab may have changed it); only
  `components/workout/workout-storage.ts` touches localStorage. A finished
  workout waits in the outbox until the server has it and carries its own id, so
  sending it twice is harmless. What was ticked is never thrown away, also not
  when Alişan changed the day meanwhile (`lib/workout-keep.ts`).
- **The account has a copy of the unfinished workout** (0027), sent with every
  change. `meet()` in `lib/workout-keep.ts` alone decides what counts when phone
  and account differ. A copy in the outbox says which versions on the account
  are in it (`known`: up to the last confirmed one, plus those sent since), and
  the route hands any other version back instead of writing over it. Only the
  signed-in client's own pages read or write it: not staff, not `/p`.
- **The screen says "Saved" only for a change the account confirmed**
  (`lib/save-state.ts`); everything else says where it really is.
- **The staff preview remembers** its running workout on that device under
  `previewScope(programId)`, and nothing of it reaches the server, the log, the
  week or "Last done".
- **The daily routine never counts as a workout**, in no number on any page. A
  day is one because it is marked (`program_days.is_daily`, 0028; before it there
  is none). Only `lib/workout-days.ts` decides which days are workouts; whoever
  counts asks it. Its ticks are one row per client and day (`daily_checks`), the
  later change wins, on the phone first like everything else.
- **One player.** A workout has a single YouTube iframe that changes its video;
  never one per exercise. A video starts by itself, muted, once its page stands
  still, and plays until the next thing happens (swipe, sheet, days, background).
  Not with reduce motion, a data saver or without a connection, and not again
  after the client paused it (`lib/video-start.ts`). Refused or late, the still
  stays with its play button, never a black box. Nothing of ours is ever drawn
  over YouTube's player.
- **A dose is never guessed.** `lib/dose.ts` reads what is clear and shows
  everything else as Alişan wrote it; stored text is never changed.
- **A deleted workout leaves an emptied copy** on the account for a while, so that
  another phone neither goes on with it nor writes it down (`deletedSession`).
- **One swipe, one exercise.** The pages are moved by `use-pager.ts` (a whole
  number plus the finger), not by a scroll position, so they can't rest between
  two; what a gesture means is decided in `lib/pager.ts`.
- **Pain reports are health data:** only the client and staff may read them, and
  they never appear in a link preview, a PDF or a shared link.
- **New code must survive an older database** (the maintainer runs migrations by
  hand): a missing table or column means "not there yet" (`isMissing` in
  `lib/records.ts`), never an error page.
- **All new user-facing strings go through i18n** with BOTH English and natural
  (physio/fitness-appropriate) Turkish — add every key to `en` AND `tr`.
- **Keep the mono + khaki theme and full dark-mode correctness** on every new
  screen (use the CSS-variable tokens, not hardcoded colors; text on a
  `bg-brand-solid` fill is `text-brand-solid-fg`, never `text-white`).
- **Migrations are hand-run in order** — write new numbered files and tell the
  maintainer what to run; never apply them yourself.
- Verify end-to-end with throwaway users + screenshots, then delete the throwaway
  users.
