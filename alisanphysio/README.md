# Train with Alisan

A coaching platform for an independent physiotherapist and personal trainer
whose clients are mainly in Canada: a public website in English and Turkish,
the client's program on their phone, and a staff area where the coach writes it.

- Live: https://www.trainwithalisan.com
- The original Vercel address, https://alisanphysio.vercel.app, still works.

There is no public sign-up. Client accounts are created by the coach.

## What it does

**Public site.** The home page with a free 30-minute call that is booked in the
page, one question at a time, without an account and in the visitor's own time
zone; the same booking at `/fms`; an assessment form; a privacy page. A signed-in
client sees their program first, staff see what waits for them.

**The client.** This month's program reads like a chat with the coach. A day
opens as a workout, one exercise per screen: video, sets, a timer, "Hurts?".
A daily routine stands on top, ticked every day, and never counts as a workout.
Everything is saved on the phone first and sent to the account when there is a
connection. Progress is about showing up, with body measurements next to it.
Nutrition is switched on per client. Each client has an address of their own
(`/<username>`), and a program can be opened without an account through a
private link (`/p/<token>`).

**The coach.** The month shelf (who still needs a program), a page per client,
answers to pain reports, a program editor, saved days and catalogue programs to
start from, an exercise and a food library, PDF export, the requests from the
public site, the free calls with their invitations, and a read-only look at the
app as any client.

## How it is built

- **Next.js 16** (App Router, TypeScript, React 19), **Supabase** (Auth and
  Postgres), **Tailwind CSS v4**, deployed on Vercel.
- The route guard is [`src/proxy.ts`](src/proxy.ts) (Next 16's name for
  `middleware`). It must sit next to `src/app`. Only the server holds a session.
- Row-level security is on for every table: a client reads only their own rows,
  staff go through `is_staff()` / `is_admin()`. The service-role key is used in
  server code only ([`src/lib/supabase/admin.ts`](src/lib/supabase/admin.ts)).
- Programs and saved days are saved by Postgres functions in one transaction.
- Times are stored in UTC and shown in the reader's time zone.
- All texts of the app are in [`src/lib/i18n.ts`](src/lib/i18n.ts) (English and
  Turkish, a test compares the two), those of the public site in
  [`src/lib/marketing-content.ts`](src/lib/marketing-content.ts).
- Colours are tokens in `src/app/globals.css` and drive light and dark mode.
- [`CLAUDE.md`](../CLAUDE.md) has the rules the code follows.

## Database

Numbered SQL files in [`supabase/migrations`](supabase/migrations). They are run
by hand, in order, in the Supabase SQL editor; nothing runs them automatically.
The app works before the newest ones have run.

Seeds, after the migrations:
[`seed_exercise_master_library.sql`](supabase/seed_exercise_master_library.sql)
and [`seed_sports_nutrition.sql`](supabase/seed_sports_nutrition.sql).

First admin: create a user under Authentication, Users, then:

```sql
update public.profiles set role = 'admin' where id = '<user-id>';
```

## Running locally

Node.js 22 or later, and a Supabase project with the migrations applied.

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values
npm run dev                  # http://localhost:3000 (not the LAN address)
```

```bash
npm run lint
npm run build
node --test "tests/*.test.cjs"   # no database or network needed
```

## Credits

Designed and specified by Berka Kadıoğlu. Implemented with AI coding agents
(Claude Code and Codex) from those specifications; every change reviewed and
tested. Built by [Kurgu Studio](https://kurgu.studio).

All rights reserved. The code is public for viewing only; no licence to use,
copy or distribute it is granted.
