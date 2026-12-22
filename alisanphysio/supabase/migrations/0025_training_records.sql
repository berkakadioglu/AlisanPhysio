-- 0025: workouts, pain reports, and exercises Alişan skips or changes.
-- Run manually AFTER 0024, in the Supabase SQL editor, as one script. It can be
-- run again without harm.
-- Deploying the app before this is safe: workouts stay on the phone and are sent
-- once this has run, and "Hurts?" is not shown, because nothing could be saved.
--
-- What it does
--   1. workouts: one row per finished workout, sent from the client's phone. The
--      phone makes the id, so the same workout can arrive twice.
--   2. program_opens: on which days a client opened a program (once a day).
--   3. pain_reports: "Hurts?" on an exercise. HEALTH DATA: only the client and
--      staff can read them. The client writes the report, staff write "seen" and
--      the answer; a trigger keeps the two apart.
--   4. program_adjustments: "skip this exercise" or "do this one instead" for the
--      month of one program. The program itself is not changed.
--   5. A new pain report puts a notification in every admin's bell. It stores
--      facts (notifications.params), the app writes the sentence.
--   6. get_shared_program (the private /p/ link) also returns the skips and
--      changes of its program, and which library exercise each row came from.
--      Never a message, a report, a workout or a name.
--
-- save_program deletes and inserts a program's days and exercises on every save,
-- so their ids change. Nothing here points at a day or an exercise: records keep
-- the program, the day's number and title, and an exercise_key (the library id,
-- or the normalised name; src/lib/exercise-key.ts).
begin;

-- Records that outlive their program keep its month and title.
create or replace function public.training_record_program()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  select p.month_start_date, p.title into new.month_start_date, new.program_title
    from public.programs p where p.id = new.program_id;
  return new;
end $$;

-- Workouts ----------------------------------------------------------------------

create table if not exists public.workouts (
  id               uuid primary key,
  client_id        uuid not null references public.profiles (id) on delete cascade,
  program_id       uuid references public.programs (id) on delete set null,
  month_start_date date,
  program_title    text,
  day_number       integer not null check (day_number between 1 and 100),
  day_title        text not null check (char_length(day_title) <= 300),
  local_date       date not null,
  started_at       timestamptz not null,
  finished_at      timestamptz not null,
  seconds          integer not null check (seconds between 1 and 172800),
  exercises_done   integer not null,
  exercises_total  integer not null,
  -- [{key, name, done, asked, state}], state: done, part, skipped, none, off
  exercises        jsonb not null,
  created_at       timestamptz not null default now(),
  constraint workouts_times check (finished_at >= started_at),
  constraint workouts_counts check (exercises_done between 0 and exercises_total and exercises_total <= 200),
  constraint workouts_exercises_list check (
    case when jsonb_typeof(exercises) = 'array'
      then jsonb_array_length(exercises) between 1 and 200 and octet_length(exercises::text) <= 100000
      else false end)
);
create index if not exists workouts_client_idx on public.workouts (client_id, finished_at desc);
create index if not exists workouts_program_idx on public.workouts (program_id);

drop trigger if exists workouts_program on public.workouts;
create trigger workouts_program before insert on public.workouts
  for each row execute function public.training_record_program();

-- Opened days -------------------------------------------------------------------

create table if not exists public.program_opens (
  client_id  uuid not null references public.profiles (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  local_date date not null,
  created_at timestamptz not null default now(),
  primary key (client_id, program_id, local_date)
);
create index if not exists program_opens_program_idx on public.program_opens (program_id);

-- Pain reports ------------------------------------------------------------------

create table if not exists public.pain_reports (
  id               uuid primary key,
  client_id        uuid not null references public.profiles (id) on delete cascade,
  program_id       uuid references public.programs (id) on delete set null,
  month_start_date date,
  program_title    text,
  day_number       integer not null check (day_number between 1 and 100),
  day_title        text not null check (char_length(day_title) <= 300),
  exercise_key     text not null check (char_length(exercise_key) between 1 and 300),
  exercise_name    text not null check (char_length(exercise_name) between 1 and 300),
  level            text not null check (level in ('little', 'lot', 'stopped')),
  -- What the client decided to do about it.
  choice           text check (choice in ('slower', 'skip')),
  words            text check (char_length(words) <= 1000),
  -- The client's own clock and calendar day.
  reported_at      timestamptz not null,
  local_date       date not null,
  -- "Fine today", tapped the next time.
  fine_at          timestamptz,
  seen_at          timestamptz,
  answer           text check (char_length(answer) <= 2000),
  answered_at      timestamptz,
  answered_by      uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists pain_reports_client_idx on public.pain_reports (client_id, reported_at desc);
create index if not exists pain_reports_program_idx on public.pain_reports (program_id);
create index if not exists pain_reports_unseen_idx on public.pain_reports (reported_at desc) where seen_at is null;

drop trigger if exists pain_reports_program on public.pain_reports;
create trigger pain_reports_program before insert on public.pain_reports
  for each row execute function public.training_record_program();

-- Like the guard on profiles: which half of a report belongs to whom.
create or replace function public.pain_reports_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.seen_at is not null or new.answer is not null
      or new.answered_at is not null or new.answered_by is not null then
      raise exception 'Only staff can answer a report.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- What it was reported for never changes; a deleted program only lets go of it.
  if new.id is distinct from old.id or new.client_id is distinct from old.client_id
    or (new.program_id is distinct from old.program_id and new.program_id is not null)
    or new.exercise_key is distinct from old.exercise_key
    or new.exercise_name is distinct from old.exercise_name
    or new.created_at is distinct from old.created_at then
    raise exception 'A report stays with its exercise.' using errcode = '42501';
  end if;

  if public.is_staff() then
    if new.level is distinct from old.level or new.choice is distinct from old.choice
      or new.words is distinct from old.words or new.reported_at is distinct from old.reported_at
      or new.local_date is distinct from old.local_date or new.fine_at is distinct from old.fine_at then
      raise exception 'Only the client can change their report.' using errcode = '42501';
    end if;
    if new.answer is distinct from old.answer then
      new.answer := nullif(btrim(new.answer), '');
      new.answered_at := case when new.answer is null then null else coalesce(old.answered_at, now()) end;
      new.answered_by := case when new.answer is null then null else auth.uid() end;
    end if;
    return new;
  end if;

  if new.seen_at is distinct from old.seen_at or new.answer is distinct from old.answer
    or new.answered_at is distinct from old.answered_at
    or new.answered_by is distinct from old.answered_by then
    raise exception 'Only staff can answer a report.' using errcode = '42501';
  end if;
  -- It hurts more, or less, than Alişan has seen.
  if new.level is distinct from old.level then new.seen_at := null; end if;
  return new;
end $$;
drop trigger if exists pain_reports_guard on public.pain_reports;
create trigger pain_reports_guard before insert or update on public.pain_reports
  for each row execute function public.pain_reports_guard();

-- Skipped and changed exercises ---------------------------------------------------

create table if not exists public.program_adjustments (
  id             uuid primary key default gen_random_uuid(),
  program_id     uuid not null references public.programs (id) on delete cascade,
  exercise_key   text not null check (char_length(exercise_key) between 1 and 300),
  exercise_name  text not null check (char_length(exercise_name) between 1 and 300),
  kind           text not null check (kind in ('skip', 'change')),
  -- A snapshot: {library_id, name, video_url, instructions, sets, reps}
  replacement    jsonb,
  -- Null: the app writes the usual sentence in the client's language.
  message        text check (char_length(message) <= 2000),
  pain_report_id uuid references public.pain_reports (id) on delete set null,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  taken_back_at  timestamptz,
  taken_back_by  uuid references public.profiles (id) on delete set null,
  constraint program_adjustments_replacement check (
    case when kind = 'skip' then replacement is null
      else coalesce(jsonb_typeof(replacement) = 'object'
        and btrim(coalesce(replacement->>'name', '')) <> ''
        and octet_length(replacement::text) <= 100000, false) end)
);
create unique index if not exists program_adjustments_one_active
  on public.program_adjustments (program_id, exercise_key) where taken_back_at is null;

-- A new one takes the place of the one before it, in the same step.
create or replace function public.program_adjustments_replace()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  update public.program_adjustments
    set taken_back_at = now(), taken_back_by = auth.uid(), updated_at = now()
    where program_id = new.program_id and exercise_key = new.exercise_key and taken_back_at is null;
  return new;
end $$;
drop trigger if exists program_adjustments_replace on public.program_adjustments;
create trigger program_adjustments_replace before insert on public.program_adjustments
  for each row execute function public.program_adjustments_replace();

-- Who may do what -----------------------------------------------------------------

alter table public.workouts            enable row level security;
alter table public.program_opens       enable row level security;
alter table public.pain_reports        enable row level security;
alter table public.program_adjustments enable row level security;

revoke all on public.workouts, public.program_opens, public.pain_reports, public.program_adjustments
  from public, anon, authenticated;
grant select, insert on public.workouts to authenticated;
grant select, insert on public.program_opens to authenticated;
grant select, insert, update, delete on public.pain_reports to authenticated;
grant select, insert, update, delete on public.program_adjustments to authenticated;
grant all on public.workouts, public.program_opens, public.pain_reports, public.program_adjustments
  to service_role;

-- A client's own rows, and only for a program written for them. Staff train too,
-- but nothing of theirs is recorded.
drop policy if exists "workouts_select_own"   on public.workouts;
drop policy if exists "workouts_insert_own"   on public.workouts;
drop policy if exists "workouts_staff_select" on public.workouts;
create policy "workouts_select_own" on public.workouts
  for select to authenticated using (client_id = auth.uid());
create policy "workouts_insert_own" on public.workouts
  for insert to authenticated with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "workouts_staff_select" on public.workouts
  for select to authenticated using (public.is_staff());

drop policy if exists "program_opens_select_own"   on public.program_opens;
drop policy if exists "program_opens_insert_own"   on public.program_opens;
drop policy if exists "program_opens_staff_select" on public.program_opens;
create policy "program_opens_select_own" on public.program_opens
  for select to authenticated using (client_id = auth.uid());
create policy "program_opens_insert_own" on public.program_opens
  for insert to authenticated with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "program_opens_staff_select" on public.program_opens
  for select to authenticated using (public.is_staff());

drop policy if exists "pain_reports_select_own"   on public.pain_reports;
drop policy if exists "pain_reports_insert_own"   on public.pain_reports;
drop policy if exists "pain_reports_update_own"   on public.pain_reports;
drop policy if exists "pain_reports_delete_own"   on public.pain_reports;
drop policy if exists "pain_reports_staff_select" on public.pain_reports;
drop policy if exists "pain_reports_staff_update" on public.pain_reports;
create policy "pain_reports_select_own" on public.pain_reports
  for select to authenticated using (client_id = auth.uid());
create policy "pain_reports_insert_own" on public.pain_reports
  for insert to authenticated with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "pain_reports_update_own" on public.pain_reports
  for update to authenticated using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "pain_reports_delete_own" on public.pain_reports
  for delete to authenticated using (client_id = auth.uid());
create policy "pain_reports_staff_select" on public.pain_reports
  for select to authenticated using (public.is_staff());
create policy "pain_reports_staff_update" on public.pain_reports
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "program_adjustments_select_own" on public.program_adjustments;
drop policy if exists "program_adjustments_staff_all"  on public.program_adjustments;
create policy "program_adjustments_select_own" on public.program_adjustments
  for select to authenticated using (
    exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "program_adjustments_staff_all" on public.program_adjustments
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Alişan's bell -------------------------------------------------------------------

alter table public.notifications add column if not exists params jsonb;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'membership_expiry', 'missing_info', 'program_review', 'manual', 'availability',
  'appointment_reminder', 'appointment_cancelled', 'pain_report'
));

-- One line per report and admin. Another level shows it as new again; a report
-- the client removes takes its line along.
create or replace function public.pain_reports_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications where type = 'pain_report' and dedupe_key = 'pain:' || old.id;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.level is not distinct from old.level then return new; end if;
  insert into public.notifications (user_id, type, title, params, dedupe_key)
    select admin.id, 'pain_report', new.exercise_name,
      jsonb_build_object('report_id', new.id, 'client_id', new.client_id,
        'client_name', client.full_name, 'exercise', new.exercise_name, 'level', new.level),
      'pain:' || new.id
    from public.profiles admin
    left join public.profiles client on client.id = new.client_id
    where admin.role = 'admin'
  on conflict (user_id, dedupe_key) do update
    set params = excluded.params, read = false, created_at = now();
  return new;
end $$;
-- Whoever is no longer staff also loses the lines they once got about others.
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select using (user_id = auth.uid() and (type <> 'pain_report' or public.is_staff()));

drop trigger if exists pain_reports_notify on public.pain_reports;
create trigger pain_reports_notify after insert or update or delete on public.pain_reports
  for each row execute function public.pain_reports_notify();

-- The private link ----------------------------------------------------------------

-- 0023's function plus library_id per exercise and the active skips and changes.
create or replace function public.get_shared_program(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.programs%rowtype; first_name text; days jsonb; ungrouped jsonb; adjustments jsonb;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43,128}$' then
    return null;
  end if;
  select * into p from public.programs
    where share_token = p_token and share_enabled = true;
  if not found then
    return null;
  end if;

  if p.kind = 'client' then
    select nullif(split_part(btrim(regexp_replace(coalesce(pr.full_name, ''), '\s+', ' ', 'g')), ' ', 1), '')
      into first_name from public.profiles pr where pr.id = p.client_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', d.title,
      'exercises', (select coalesce(jsonb_agg(jsonb_build_object(
          'name', e.name, 'sets', e.sets, 'reps', e.reps, 'instructions', e.instructions,
          'media_url', e.media_url, 'library_video_url', l.youtube_url, 'library_id', e.library_id
        ) order by e.order_index, e.id), '[]'::jsonb)
        from public.exercises e
        left join public.exercise_library l on l.id = e.library_id
        where e.program_id = p.id and e.day_id = d.id)
    ) order by d.order_index, d.id), '[]'::jsonb)
    into days
    from public.program_days d where d.program_id = p.id;

  -- Legacy exercises without a valid day (shown as a last day, like the dashboard).
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', e.name, 'sets', e.sets, 'reps', e.reps, 'instructions', e.instructions,
      'media_url', e.media_url, 'library_video_url', l.youtube_url, 'library_id', e.library_id
    ) order by e.order_index, e.id), '[]'::jsonb)
    into ungrouped
    from public.exercises e
    left join public.exercise_library l on l.id = e.library_id
    where e.program_id = p.id
      and not exists (select 1 from public.program_days d where d.id = e.day_id and d.program_id = p.id);

  select coalesce(jsonb_agg(jsonb_build_object(
      'exercise_key', a.exercise_key, 'exercise_name', a.exercise_name,
      'kind', a.kind, 'replacement', a.replacement
    ) order by a.created_at, a.id), '[]'::jsonb)
    into adjustments
    from public.program_adjustments a
    where a.program_id = p.id and a.taken_back_at is null;

  return jsonb_build_object(
    'kind', p.kind,
    'title', p.title,
    'month_start_date', p.month_start_date,
    'notes', p.notes,
    'first_name', first_name,
    'days', days,
    'ungrouped', ungrouped,
    'adjustments', adjustments
  );
end $$;
revoke all on function public.get_shared_program(text) from public, anon, authenticated;
grant execute on function public.get_shared_program(text) to anon, authenticated;

-- Trigger functions are not an API for the browser.
revoke all on function public.training_record_program() from public, anon, authenticated;
revoke all on function public.pain_reports_guard() from public, anon, authenticated;
revoke all on function public.program_adjustments_replace() from public, anon, authenticated;
revoke all on function public.pain_reports_notify() from public, anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run after the migration; run each statement on its own: the SQL
-- editor only shows the last result of a run). Every boolean should be true.
--
-- select
--   (select count(*) = 4 from pg_class c join pg_namespace n on n.oid = c.relnamespace
--     where n.nspname = 'public' and c.relrowsecurity
--     and c.relname in ('workouts', 'program_opens', 'pain_reports', 'program_adjustments')) as four_tables_rls_on,
--   not has_table_privilege('anon', 'public.workouts', 'select')
--     and not has_table_privilege('anon', 'public.program_opens', 'select')
--     and not has_table_privilege('anon', 'public.pain_reports', 'select')
--     and not has_table_privilege('anon', 'public.program_adjustments', 'select') as closed_without_signing_in,
--   not has_table_privilege('authenticated', 'public.workouts', 'update')
--     and not has_table_privilege('authenticated', 'public.workouts', 'delete') as workouts_never_change,
--   (select array_agg(policyname::text order by policyname) = array['pain_reports_delete_own',
--     'pain_reports_insert_own', 'pain_reports_select_own', 'pain_reports_staff_select',
--     'pain_reports_staff_update', 'pain_reports_update_own']
--     from pg_policies where schemaname = 'public' and tablename = 'pain_reports') as pain_policies,
--   (select array_agg(policyname::text order by policyname) = array['program_adjustments_select_own',
--     'program_adjustments_staff_all']
--     from pg_policies where schemaname = 'public' and tablename = 'program_adjustments') as adjustment_policies,
--   exists(select 1 from pg_trigger where tgrelid = 'public.pain_reports'::regclass
--     and tgname = 'pain_reports_guard' and not tgisinternal) as pain_guarded,
--   exists(select 1 from pg_trigger where tgrelid = 'public.pain_reports'::regclass
--     and tgname = 'pain_reports_notify' and not tgisinternal) as pain_rings_the_bell,
--   exists(select 1 from pg_indexes where schemaname = 'public'
--     and indexname = 'program_adjustments_one_active') as one_active_adjustment,
--   (select pg_get_constraintdef(oid) like '%pain_report%' from pg_constraint
--     where conname = 'notifications_type_check') as bell_knows_pain,
--   (select prosrc like '%adjustments%' and prosecdef from pg_proc
--     where oid = 'public.get_shared_program(text)'::regprocedure) as link_carries_changes,
--   public.get_shared_program('not-a-token') is null as junk_token_returns_null;
--
-- begin; set local role anon; select count(*) from public.pain_reports; rollback;
-- (must fail: permission denied for table pain_reports)
-- -----------------------------------------------------------------------------
