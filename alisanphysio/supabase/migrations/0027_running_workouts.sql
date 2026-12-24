-- 0027: the unfinished workout is kept on the account too.
-- Run manually AFTER 0026, in the Supabase SQL editor, as one script. It can be
-- run again without harm.
-- Deploying the app before this is safe: an unfinished workout stays on the phone
-- alone, as before, and the workout screen says "Saved on this phone".
--
-- What it does
--   running_workouts: one row per unfinished workout, sent from the client's phone
--   with every tick. Lose the page or change the phone, and it goes on from here.
--   The phone makes the id, and the finished workout has the same one.
--
-- Two things the database itself looks after, whatever a phone sends and in
-- whatever order it arrives (a request can be late, or come twice):
--   1. An older copy never takes the place of a newer one (changed_at, the phone's
--      time of the last change).
--   2. A workout that is in public.workouts has no row here, and never gets one
--      again. Finishing removes it.
-- Neither ends in an error: the write is passed over and no row comes back, so no
-- phone keeps sending the same thing.
--
-- Only the client reads their row. Staff see finished workouts, as before.
begin;

create table if not exists public.running_workouts (
  id         uuid primary key,
  client_id  uuid not null references public.profiles (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  day_number integer not null check (day_number between 1 and 100),
  -- The workout as the phone keeps it (src/lib/workout.ts, serializeSession).
  state      jsonb not null,
  -- The client's own clock.
  changed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint running_workouts_state check (
    case when jsonb_typeof(state) = 'object' then octet_length(state::text) <= 100000 else false end)
);
create index if not exists running_workouts_client_idx on public.running_workouts (client_id, changed_at desc);
create index if not exists running_workouts_program_idx on public.running_workouts (program_id);

-- Both triggers take the same lock for one workout, so finishing it and a late
-- copy of it can't pass each other unseen. It is let go with the transaction.
create or replace function public.running_workouts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.client_id is distinct from old.client_id
      or new.program_id is distinct from old.program_id then
      raise exception 'A workout stays with its client and program.' using errcode = '42501';
    end if;
    if new.changed_at < old.changed_at then return null; end if;
    new.created_at := old.created_at;
    new.updated_at := now();
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.id::text, 27));
  if exists (select 1 from public.workouts w where w.id = new.id and w.client_id = new.client_id) then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists running_workouts_guard on public.running_workouts;
create trigger running_workouts_guard before insert or update on public.running_workouts
  for each row execute function public.running_workouts_guard();

create or replace function public.workouts_end_running()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.id::text, 27));
  delete from public.running_workouts r where r.id = new.id and r.client_id = new.client_id;
  return null;
end $$;
drop trigger if exists workouts_end_running on public.workouts;
create trigger workouts_end_running after insert on public.workouts
  for each row execute function public.workouts_end_running();

-- Who may do what -----------------------------------------------------------------

alter table public.running_workouts enable row level security;

revoke all on public.running_workouts from public, anon, authenticated;
grant select, insert, update, delete on public.running_workouts to authenticated;
grant all on public.running_workouts to service_role;

-- A client's own rows, and only for a program written for them. Nobody else reads
-- them, staff neither, and nothing of staff is recorded.
drop policy if exists "running_workouts_select_own" on public.running_workouts;
drop policy if exists "running_workouts_insert_own" on public.running_workouts;
drop policy if exists "running_workouts_update_own" on public.running_workouts;
drop policy if exists "running_workouts_delete_own" on public.running_workouts;
create policy "running_workouts_select_own" on public.running_workouts
  for select to authenticated using (client_id = auth.uid() and not public.is_staff());
create policy "running_workouts_insert_own" on public.running_workouts
  for insert to authenticated with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "running_workouts_update_own" on public.running_workouts
  for update to authenticated using (client_id = auth.uid() and not public.is_staff())
  with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "running_workouts_delete_own" on public.running_workouts
  for delete to authenticated using (client_id = auth.uid() and not public.is_staff());

-- Trigger functions are not an API for the browser.
revoke all on function public.running_workouts_guard() from public, anon, authenticated;
revoke all on function public.workouts_end_running() from public, anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run after the migration; run each statement on its own: the SQL
-- editor only shows the last result of a run). Every boolean should be true.
--
-- select
--   (select c.relrowsecurity from pg_class c
--     where c.oid = 'public.running_workouts'::regclass) as rls_on,
--   not has_table_privilege('anon', 'public.running_workouts', 'select')
--     and not has_table_privilege('anon', 'public.running_workouts', 'insert') as closed_without_signing_in,
--   (select array_agg(policyname::text order by policyname) = array['running_workouts_delete_own',
--     'running_workouts_insert_own', 'running_workouts_select_own', 'running_workouts_update_own']
--     from pg_policies where schemaname = 'public' and tablename = 'running_workouts') as only_the_clients_own,
--   (select bool_and(coalesce(qual, '') || coalesce(with_check, '') like '%NOT is_staff()%')
--     from pg_policies where schemaname = 'public' and tablename = 'running_workouts') as not_for_staff,
--   exists(select 1 from pg_trigger where tgrelid = 'public.running_workouts'::regclass
--     and tgname = 'running_workouts_guard' and not tgisinternal) as older_never_over_newer,
--   exists(select 1 from pg_trigger where tgrelid = 'public.workouts'::regclass
--     and tgname = 'workouts_end_running' and not tgisinternal) as finishing_removes_it,
--   not has_function_privilege('authenticated', 'public.running_workouts_guard()', 'execute')
--     and not has_function_privilege('authenticated', 'public.workouts_end_running()', 'execute') as functions_closed;
--
-- Later, whenever you like: a workout that is finished and still has a copy (must be 0).
-- select count(*) from public.running_workouts r join public.workouts w on w.id = r.id;
--
-- begin; set local role anon; select count(*) from public.running_workouts; rollback;
-- (must fail: permission denied for table running_workouts)
-- -----------------------------------------------------------------------------
