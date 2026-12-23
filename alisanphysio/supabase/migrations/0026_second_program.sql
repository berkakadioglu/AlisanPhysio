-- 0026: a month can have more than one program for the same client.
-- Run manually AFTER 0025, in the Supabase SQL editor, as one script. It can be
-- run again without harm.
-- Deploying the app before this is safe: everything works as before, only adding
-- a second program to a month ends in a sentence that says it isn't possible yet.
--
-- What it does
--   Drops the unique index of 0018 that allowed one program per client and month.
--   Nothing else changes: no column, no policy, no function, no row. The plain
--   index on the same columns (programs_client_month_idx) stays, so finding a
--   client's month is as fast as before.
--
-- From then on the newest program of a month (created_at) is that month's
-- program; the one before it keeps its workouts, pain reports, skips, review and
-- private link. That rule lives in the app (src/lib/month-programs.ts), and the
-- app asks before it writes into a month that has a program already.
--
-- Do not run 0018 again afterwards: it would try to make the index anew, which
-- fails as soon as one month has two programs.
begin;

drop index if exists public.programs_client_month_uidx;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run after the migration; run each statement on its own: the SQL
-- editor only shows the last result of a run). Every boolean should be true.
--
-- select
--   to_regclass('public.programs_client_month_uidx') is null as a_month_can_have_two,
--   to_regclass('public.programs_client_month_idx') is not null as months_still_indexed,
--   not exists(select 1 from pg_index i where i.indrelid = 'public.programs'::regclass and i.indisunique
--     and pg_get_indexdef(i.indexrelid) like '%month_start_date%') as no_other_index_forbids_it,
--   to_regclass('public.programs_id_client_uidx') is not null as reviews_still_tied_to_the_client,
--   (select relrowsecurity from pg_class where oid = 'public.programs'::regclass) as rls_on,
--   (select pg_get_expr(polqual, polrelid) like '%client_id = auth.uid()%' from pg_policy
--     where polrelid = 'public.programs'::regclass and polname = 'programs_select_own') as clients_read_only_their_own;
--
-- Months with more than one program (none right after the migration):
-- select client_id, month_start_date, count(*) as programs from public.programs
--   where kind = 'client' group by 1, 2 having count(*) > 1 order by 2 desc;
-- -----------------------------------------------------------------------------
