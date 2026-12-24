-- 0028: the daily routine, its ticks, and the invitation to a free call.
-- Run manually AFTER 0027, in the Supabase SQL editor, as one script. It can be
-- run again without harm: days are only marked the first time, so what Alişan
-- switched on or off since then stays.
-- Deploying the app before this is safe: there is no daily routine and no switch
-- for it, everything else is as before. Running it before the deploy is safe too:
-- the app that is live then does not know the mark, so save_program goes by the
-- title until the new one says it itself.
--
-- LOOK FIRST. Which titles will be marked (nothing is changed, no names). One day
-- of a program at most: the last one with the word "daily" or "günlük" in its
-- title, and never the only day a program has. Of the saved days, every one.
--
-- with days as (
--   select 'program' as kind, d.title, d.title ~* '\m(daily|g[üÜ]nl[üÜ]k)\M' as has_the_word,
--     count(*) over (partition by d.program_id) as days,
--     row_number() over (partition by d.program_id, d.title ~* '\m(daily|g[üÜ]nl[üÜ]k)\M'
--       order by d.order_index desc, d.id desc) as from_the_end
--   from public.program_days d
--   union all
--   select 'saved day', s.title, s.title ~* '\m(daily|g[üÜ]nl[üÜ]k)\M', 2, 1 from public.day_templates s
-- )
-- select kind, title, count(*) as how_often, days > 1 and from_the_end = 1 as will_be_marked
--   from days where has_the_word or title ilike '%daily%' or title ilike '%günlük%'
--   group by 1, 2, 4 order by 4 desc, 1, 3 desc, 2;
--
-- What it does
--   1. program_days.is_daily and day_templates.is_daily: this day is done every day,
--      next to the workouts, and never counts as one. At most one per program.
--   2. save_program, copy_catalog_program, save_day_template, update_day_template
--      (and its Undo) and get_shared_program carry the mark. Nothing else in them
--      changed, and they are called as before.
--   3. daily_checks: what a client ticked of the routine, one row per day, sent from
--      their phone. An older change never takes the place of a newer one, whatever
--      arrives when; the write is passed over without an error.
--   4. fms_bookings.invited_at: when Alişan sent the invitation to a free call.
--   5. A new free call puts a line in every admin's bell, as a pain report does. It
--      leaves when the call is cancelled. Only staff can read those lines.
--
-- Do not run 0021, 0022 or 0025 again afterwards: they would put back functions
-- that don't know the mark, and a bell that doesn't know the calls.
begin;

-- The daily routine ---------------------------------------------------------------

-- "Daily Functional Yoga", "–Daily Physiotherapy", "Günlük rutin"; not "Day1 -PUSH".
create or replace function public.is_daily_title(p_title text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_title, '') ~* '\m(daily|g[üÜ]nl[üÜ]k)\M'
$$;
revoke all on function public.is_daily_title(text) from public, anon;
grant execute on function public.is_daily_title(text) to authenticated, service_role;

do $$
begin
  -- Only while the column is new: a second run must not undo what Alişan chose.
  if not exists(select 1 from information_schema.columns where table_schema = 'public'
    and table_name = 'program_days' and column_name = 'is_daily') then
    alter table public.program_days add column is_daily boolean not null default false;
    update public.program_days d set is_daily = true
      where d.id in (
        select distinct on (x.program_id) x.id from public.program_days x
          where public.is_daily_title(x.title)
          order by x.program_id, x.order_index desc, x.id desc)
      and exists(select 1 from public.program_days o where o.program_id = d.program_id and o.id <> d.id);
  end if;
  if not exists(select 1 from information_schema.columns where table_schema = 'public'
    and table_name = 'day_templates' and column_name = 'is_daily') then
    alter table public.day_templates add column is_daily boolean not null default false;
    update public.day_templates set is_daily = true where public.is_daily_title(title);
  end if;
end $$;
create unique index if not exists program_days_one_daily
  on public.program_days (program_id) where is_daily;

-- RLS is unchanged: program_days and day_templates keep their policies, which cover
-- the new column (clients read only the days of their own programs).

-- save_program (0022): identical signature and body, except is_daily.
create or replace function public.save_program(
  p_id uuid, p_kind text, p_client_id uuid, p_month_start_date date,
  p_title text, p_notes text, p_days jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare result_id uuid; day_row jsonb; ex jsonb; day_id uuid; library_id uuid;
  template_id uuid; di integer := 0; ei integer; existing public.programs%rowtype;
  daily_at integer;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'staff_access_required' using errcode = '42501';
  end if;
  if nullif(btrim(p_title), '') is null or length(p_title) > 300 then
    raise exception 'program_invalid_title' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('client', 'catalog')
    or (p_kind = 'client' and (p_client_id is null or p_month_start_date is null))
    or (p_kind = 'catalog' and (p_client_id is not null or p_month_start_date is not null)) then
    raise exception 'program_invalid_shape' using errcode = '23514';
  end if;
  if p_days is null or jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) > 100 then
    raise exception 'program_invalid_days' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.programs(kind, client_id, month_start_date, title, notes)
      values(p_kind, p_client_id, p_month_start_date, btrim(p_title), nullif(btrim(p_notes), ''))
      returning id into result_id;
  else
    select * into existing from public.programs where id = p_id for update;
    if not found then raise exception 'program_not_found' using errcode = 'P0002'; end if;
    -- Assignment is a NEW snapshot, never conversion/reparenting of a source.
    if existing.kind <> p_kind or existing.client_id is distinct from p_client_id then
      raise exception 'program_ownership_immutable' using errcode = '23514';
    end if;
    if existing.month_start_date is distinct from p_month_start_date
      and exists(select 1 from public.program_reviews where program_id = p_id) then
      raise exception 'program_reviewed_month_locked' using errcode = '23514';
    end if;
    update public.programs set title = btrim(p_title), notes = nullif(btrim(p_notes), ''),
      month_start_date = p_month_start_date where id = p_id;
    result_id := p_id;
    delete from public.exercises where program_id = result_id;
    delete from public.program_days where program_id = result_id;
  end if;
  -- The daily routine: the day that says so. When no day says anything (an app
  -- from before 0028), the title decides, as it did for the days in 0028.
  if exists(select 1 from jsonb_array_elements(p_days) d where d.value ? 'is_daily') then
    select max(d.at) - 1 into daily_at from jsonb_array_elements(p_days) with ordinality d(value, at)
      where d.value->'is_daily' = 'true'::jsonb;
  elsif jsonb_array_length(p_days) > 1 then
    select max(d.at) - 1 into daily_at from jsonb_array_elements(p_days) with ordinality d(value, at)
      where public.is_daily_title(d.value->>'title');
  end if;
  for day_row in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(day_row->'exercises') is distinct from 'array' then
      raise exception 'program_invalid_exercises' using errcode = '22023';
    end if;
    -- CASE, not AND: the cast must never run on a value that isn't a uuid.
    template_id := case
      when coalesce(day_row->>'source_template_id', '')
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (day_row->>'source_template_id')::uuid end;
    if template_id is not null then
      select t.id into template_id from public.day_templates t
        where t.id = template_id for key share;
    end if;
    insert into public.program_days(program_id, title, order_index, source_template_label, source_template_id, is_daily)
      values(result_id, nullif(btrim(day_row->>'title'), ''), di,
        left(nullif(btrim(day_row->>'source_template_label'), ''), 200), template_id,
        coalesce(di = daily_at, false))
      returning id into day_id;
    ei := 0;
    for ex in select value from jsonb_array_elements(day_row->'exercises') loop
      if nullif(btrim(ex->>'name'), '') is null then
        raise exception 'program_invalid_exercise_name' using errcode = '22023';
      end if;
      library_id := nullif(ex->>'library_id', '')::uuid;
      if library_id is null and coalesce((ex->>'saveToLibrary')::boolean, false) then
        insert into public.exercise_library(name, default_instructions)
          values(btrim(ex->>'name'), nullif(btrim(ex->>'instructions'), ''))
          on conflict(name) do nothing;
        select id into library_id from public.exercise_library where name = btrim(ex->>'name');
      end if;
      if (ex->>'sets')::integer < 0 then
        raise exception 'program_invalid_sets' using errcode = '22023';
      end if;
      insert into public.exercises(program_id, day_id, name, sets, reps, instructions, media_url, library_id, order_index)
        values(result_id, day_id, btrim(ex->>'name'), (ex->>'sets')::integer,
          nullif(btrim(ex->>'reps'), ''), nullif(btrim(ex->>'instructions'), ''),
          nullif(btrim(ex->>'media_url'), ''), library_id, ei);
      ei := ei + 1;
    end loop;
    di := di + 1;
  end loop;
  return result_id;
end $$;
revoke all on function public.save_program(uuid, text, uuid, date, text, text, jsonb) from public, anon;
grant execute on function public.save_program(uuid, text, uuid, date, text, text, jsonb) to authenticated;

-- copy_catalog_program (0022): identical, except is_daily.
create or replace function public.copy_catalog_program(
  p_source_id uuid, p_client_id uuid, p_month_start_date date,
  p_title text, p_ungrouped_title text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare source public.programs%rowtype; result_id uuid; days jsonb; ungrouped jsonb;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'staff_access_required' using errcode = '42501';
  end if;
  select * into source from public.programs where id = p_source_id and kind = 'catalog' for share;
  if not found then raise exception 'catalog_not_found' using errcode = 'P0002'; end if;
  if p_client_id is not null then
    if p_month_start_date is null or extract(day from p_month_start_date) <> 1 then
      raise exception 'program_invalid_month' using errcode = '22023';
    end if;
    if not exists(select 1 from public.profiles where id = p_client_id and role = 'client') then
      raise exception 'catalog_invalid_client' using errcode = '22023';
    end if;
    -- No inserts before this check. The existing unique index also closes races.
    if exists(select 1 from public.programs where kind = 'client'
      and client_id = p_client_id and month_start_date = p_month_start_date) then
      raise exception 'program_month_taken' using errcode = '23505';
    end if;
  elsif p_month_start_date is not null then
    raise exception 'program_invalid_shape' using errcode = '23514';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('title', d.title,
    'source_template_label', d.source_template_label,
    'source_template_id', d.source_template_id,
    'is_daily', d.is_daily, 'exercises',
    (select coalesce(jsonb_agg(jsonb_build_object(
      'name', e.name, 'sets', e.sets, 'reps', e.reps, 'instructions', e.instructions,
      'media_url', e.media_url, 'library_id', e.library_id
    ) order by e.order_index, e.id), '[]'::jsonb)
      from public.exercises e where e.program_id = source.id and e.day_id = d.id)
  ) order by d.order_index, d.id), '[]'::jsonb) into days
    from public.program_days d where d.program_id = source.id;

  -- Preserve legacy exercises that have no valid day, just like loadEditorDays.
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', e.name, 'sets', e.sets, 'reps', e.reps, 'instructions', e.instructions,
    'media_url', e.media_url, 'library_id', e.library_id
  ) order by e.order_index, e.id), '[]'::jsonb) into ungrouped
    from public.exercises e where e.program_id = source.id
      and not exists(select 1 from public.program_days d where d.id = e.day_id and d.program_id = source.id);
  if jsonb_array_length(ungrouped) > 0 then
    days := days || jsonb_build_array(jsonb_build_object(
      'title', coalesce(nullif(btrim(p_ungrouped_title), ''), 'Other exercises'), 'exercises', ungrouped));
  end if;

  result_id := public.save_program(null,
    case when p_client_id is null then 'catalog' else 'client' end,
    p_client_id, p_month_start_date, coalesce(p_title, source.title), source.notes, days);
  if p_client_id is not null then
    update public.programs set source_program_id = source.id where id = result_id;
  end if;
  return result_id;
end $$;
revoke all on function public.copy_catalog_program(uuid, uuid, date, text, text) from public, anon;
grant execute on function public.copy_catalog_program(uuid, uuid, date, text, text) to authenticated;

-- save_day_template (0021): identical, except is_daily.
create or replace function public.save_day_template(
  p_id uuid, p_title text, p_exercises jsonb, p_source_label text, p_replace_id uuid
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare result_id uuid; ex jsonb; library_id uuid; ei integer := 0; daily boolean;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'staff_access_required' using errcode = '42501';
  end if;
  if nullif(btrim(p_title), '') is null or length(p_title) > 300 then
    raise exception 'day_template_invalid_title' using errcode = '22023';
  end if;
  -- An empty day cannot be saved.
  if p_exercises is null or jsonb_typeof(p_exercises) <> 'array'
    or jsonb_array_length(p_exercises) = 0 or jsonb_array_length(p_exercises) > 200 then
    raise exception 'day_template_invalid_exercises' using errcode = '22023';
  end if;
  if p_replace_id is not null and p_replace_id = p_id then
    raise exception 'day_template_invalid_replace' using errcode = '22023';
  end if;

  if p_replace_id is not null then
    update public.day_templates set deleted_at = now()
      where id = p_replace_id and deleted_at is null;
    if not found then raise exception 'day_template_replace_not_found' using errcode = 'P0002'; end if;
  end if;

  -- The mark comes with the exercises: there is no other place for it without
  -- another signature. Nothing said (an app from before 0028): null.
  select bool_or(e.value->'is_daily' = 'true'::jsonb) into daily
    from jsonb_array_elements(p_exercises) e where e.value ? 'is_daily';

  if p_id is null then
    insert into public.day_templates(title, source_label, is_daily)
      values(btrim(p_title), left(nullif(btrim(p_source_label), ''), 300),
        coalesce(daily, public.is_daily_title(p_title)))
      returning id into result_id;
  else
    -- Always sets title, so the touch trigger records the content change.
    update public.day_templates set title = btrim(p_title), is_daily = coalesce(daily, is_daily)
      where id = p_id and deleted_at is null
      returning id into result_id;
    if result_id is null then raise exception 'day_template_not_found' using errcode = 'P0002'; end if;
    delete from public.day_template_exercises where template_id = result_id;
  end if;

  for ex in select value from jsonb_array_elements(p_exercises) loop
    if jsonb_typeof(ex) is distinct from 'object' or nullif(btrim(ex->>'name'), '') is null then
      raise exception 'day_template_invalid_exercise_name' using errcode = '22023';
    end if;
    library_id := nullif(ex->>'library_id', '')::uuid;
    if library_id is null and coalesce((ex->>'saveToLibrary')::boolean, false) then
      insert into public.exercise_library(name, default_instructions)
        values(btrim(ex->>'name'), nullif(btrim(ex->>'instructions'), ''))
        on conflict(name) do nothing;
      select id into library_id from public.exercise_library where name = btrim(ex->>'name');
    end if;
    if (ex->>'sets')::integer < 0 then
      raise exception 'day_template_invalid_sets' using errcode = '22023';
    end if;
    insert into public.day_template_exercises(template_id, name, sets, reps, instructions, media_url, library_id, order_index)
      values(result_id, btrim(ex->>'name'), (ex->>'sets')::integer,
        nullif(btrim(ex->>'reps'), ''), nullif(btrim(ex->>'instructions'), ''),
        nullif(btrim(ex->>'media_url'), ''), library_id, ei);
    ei := ei + 1;
  end loop;
  return result_id;
end $$;
revoke all on function public.save_day_template(uuid, text, jsonb, text, uuid) from public, anon;
grant execute on function public.save_day_template(uuid, text, jsonb, text, uuid) to authenticated;

-- update_day_template (0022): identical, except that the version it keeps has its mark.
create or replace function public.update_day_template(p_id uuid, p_exercises jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare live public.day_templates%rowtype; archive_id uuid;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'staff_access_required' using errcode = '42501';
  end if;
  select * into live from public.day_templates
    where id = p_id and deleted_at is null for update;
  if not found then raise exception 'day_template_not_found' using errcode = 'P0002'; end if;

  insert into public.day_templates(title, source_label, created_at, updated_at, deleted_at, is_daily)
    values(live.title, live.source_label, live.created_at, live.updated_at, now(), live.is_daily)
    returning id into archive_id;
  insert into public.day_template_exercises(template_id, name, sets, reps, instructions, media_url, library_id, order_index)
    select archive_id, e.name, e.sets, e.reps, e.instructions, e.media_url, e.library_id, e.order_index
      from public.day_template_exercises e where e.template_id = live.id;

  perform public.save_day_template(live.id, live.title, p_exercises, null, null);
  return archive_id;
end $$;
revoke all on function public.update_day_template(uuid, jsonb) from public, anon;
grant execute on function public.update_day_template(uuid, jsonb) to authenticated;

-- revert_day_template_update (0022): identical, except that the mark comes back too.
create or replace function public.revert_day_template_update(p_id uuid, p_archive_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare archived public.day_templates%rowtype;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'staff_access_required' using errcode = '42501';
  end if;
  if p_id is null or p_archive_id is null or p_id = p_archive_id then
    raise exception 'day_template_invalid_revert' using errcode = '22023';
  end if;
  perform 1 from public.day_templates where id = p_id and deleted_at is null for update;
  if not found then raise exception 'day_template_not_found' using errcode = 'P0002'; end if;
  select * into archived from public.day_templates
    where id = p_archive_id and deleted_at is not null for update;
  if not found then raise exception 'day_template_restore_not_found' using errcode = 'P0002'; end if;

  delete from public.day_template_exercises where template_id = p_id;
  insert into public.day_template_exercises(template_id, name, sets, reps, instructions, media_url, library_id, order_index)
    select p_id, e.name, e.sets, e.reps, e.instructions, e.media_url, e.library_id, e.order_index
      from public.day_template_exercises e where e.template_id = archived.id;
  -- updated_at is not a trigger column, so this keeps the restored time.
  update public.day_templates set updated_at = archived.updated_at, is_daily = archived.is_daily where id = p_id;
  delete from public.day_templates where id = archived.id;
end $$;
revoke all on function public.revert_day_template_update(uuid, uuid) from public, anon;
grant execute on function public.revert_day_template_update(uuid, uuid) to authenticated;

-- get_shared_program (0025): identical, except is_daily per day.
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
      'is_daily', d.is_daily,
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

-- What was ticked of it -------------------------------------------------------------

create table if not exists public.daily_checks (
  client_id  uuid not null references public.profiles (id) on delete cascade,
  -- The client's own calendar day.
  local_date date not null,
  program_id uuid references public.programs (id) on delete set null,
  -- The exercise_keys that are done (src/lib/exercise-key.ts), and how many there were.
  done       jsonb not null,
  total      integer not null check (total between 1 and 200),
  all_done   boolean not null,
  -- The client's own clock.
  changed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (client_id, local_date),
  constraint daily_checks_done_list check (
    case when jsonb_typeof(done) = 'array'
      then jsonb_array_length(done) <= 200 and octet_length(done::text) <= 70000
        and not jsonb_path_exists(done, 'strict $[*] ? (@.type() != "string")')
      else false end),
  constraint daily_checks_all_done check (not all_done or done <> '[]'::jsonb)
);
create index if not exists daily_checks_program_idx on public.daily_checks (program_id);

create or replace function public.daily_checks_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.client_id is distinct from old.client_id or new.local_date is distinct from old.local_date then
    raise exception 'A day stays with its client.' using errcode = '42501';
  end if;
  if new.changed_at < old.changed_at then return null; end if;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists daily_checks_guard on public.daily_checks;
create trigger daily_checks_guard before update on public.daily_checks
  for each row execute function public.daily_checks_guard();

alter table public.daily_checks enable row level security;
revoke all on public.daily_checks from public, anon, authenticated;
grant select, insert, update on public.daily_checks to authenticated;
grant all on public.daily_checks to service_role;

-- As for workouts: a client's own rows, and only for a program written for them.
-- Staff read them; nothing of staff is recorded.
drop policy if exists "daily_checks_select_own"   on public.daily_checks;
drop policy if exists "daily_checks_insert_own"   on public.daily_checks;
drop policy if exists "daily_checks_update_own"   on public.daily_checks;
drop policy if exists "daily_checks_staff_select" on public.daily_checks;
create policy "daily_checks_select_own" on public.daily_checks
  for select to authenticated using (client_id = auth.uid());
create policy "daily_checks_insert_own" on public.daily_checks
  for insert to authenticated with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "daily_checks_update_own" on public.daily_checks
  for update to authenticated using (client_id = auth.uid() and not public.is_staff())
  with check (
    client_id = auth.uid() and not public.is_staff()
    and exists (select 1 from public.programs p
      where p.id = program_id and p.client_id = auth.uid() and p.kind = 'client'));
create policy "daily_checks_staff_select" on public.daily_checks
  for select to authenticated using (public.is_staff());

-- Free calls ----------------------------------------------------------------------

-- Null until Alişan sent the invitation. The staff policies of 0019 cover it.
alter table public.fms_bookings add column if not exists invited_at timestamptz;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'membership_expiry', 'missing_info', 'program_review', 'manual', 'availability',
  'appointment_reminder', 'appointment_cancelled', 'pain_report', 'free_call'
));

-- One line per call and admin. Facts only, the app writes the sentence. Moving a
-- call changes its line without ringing again.
create or replace function public.fms_bookings_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications where type = 'free_call' and dedupe_key = 'call:' || old.id;
    return old;
  end if;
  if new.status = 'cancelled' then
    delete from public.notifications where type = 'free_call' and dedupe_key = 'call:' || new.id;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'cancelled' then
    if new.starts_at is distinct from old.starts_at then
      update public.notifications set params = params || jsonb_build_object('starts_at', new.starts_at)
        where type = 'free_call' and dedupe_key = 'call:' || new.id;
    end if;
    return new;
  end if;
  if new.status <> 'booked' then return new; end if;
  insert into public.notifications (user_id, type, title, params, dedupe_key)
    select admin.id, 'free_call', left(new.full_name, 300),
      jsonb_build_object('booking_id', new.id, 'name', new.full_name, 'starts_at', new.starts_at),
      'call:' || new.id
    from public.profiles admin where admin.role = 'admin'
  on conflict (user_id, dedupe_key) do nothing;
  return new;
end $$;
drop trigger if exists fms_bookings_notify on public.fms_bookings;
create trigger fms_bookings_notify after insert or update or delete on public.fms_bookings
  for each row execute function public.fms_bookings_notify();

-- Whoever is no longer staff also loses the lines they once got about others (0025).
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select using (user_id = auth.uid() and (type not in ('pain_report', 'free_call') or public.is_staff()));

-- Trigger functions are not an API for the browser.
revoke all on function public.daily_checks_guard() from public, anon, authenticated;
revoke all on function public.fms_bookings_notify() from public, anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run after the migration; run each statement on its own: the SQL
-- editor only shows the last result of a run). Every boolean should be true.
--
-- select
--   (select count(*) = 2 from information_schema.columns where table_schema = 'public'
--     and table_name in ('program_days', 'day_templates') and column_name = 'is_daily'
--     and is_nullable = 'NO' and column_default = 'false') as days_have_the_mark,
--   (select indisunique from pg_index where indexrelid = 'public.program_days_one_daily'::regclass) as one_per_program,
--   not exists(select 1 from public.program_days d where d.is_daily
--     and not exists(select 1 from public.program_days o where o.program_id = d.program_id and o.id <> d.id)
--     and public.is_daily_title(d.title)) as never_the_only_day,
--   public.is_daily_title('–Daily Physiotherapy & Corrective Exercises') and public.is_daily_title('GÜNLÜK rutin')
--     and not public.is_daily_title('Day1 -PUSH') as titles_are_read,
--   (select bool_and(prosrc like '%is_daily%') and count(*) = 6 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--     where n.nspname = 'public' and p.proname in ('save_program', 'copy_catalog_program', 'save_day_template',
--     'update_day_template', 'revert_day_template_update', 'get_shared_program')) as functions_carry_it,
--   (select c.relrowsecurity from pg_class c where c.oid = 'public.daily_checks'::regclass) as rls_on,
--   not has_table_privilege('anon', 'public.daily_checks', 'select')
--     and not has_table_privilege('authenticated', 'public.daily_checks', 'delete') as closed_without_signing_in,
--   (select array_agg(policyname::text order by policyname) = array['daily_checks_insert_own',
--     'daily_checks_select_own', 'daily_checks_staff_select', 'daily_checks_update_own']
--     from pg_policies where schemaname = 'public' and tablename = 'daily_checks') as daily_policies,
--   exists(select 1 from pg_trigger where tgrelid = 'public.daily_checks'::regclass
--     and tgname = 'daily_checks_guard' and not tgisinternal) as older_never_over_newer,
--   exists(select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'fms_bookings' and column_name = 'invited_at') as calls_know_the_invitation,
--   exists(select 1 from pg_trigger where tgrelid = 'public.fms_bookings'::regclass
--     and tgname = 'fms_bookings_notify' and not tgisinternal) as calls_ring_the_bell,
--   (select qual like '%free_call%' and qual like '%is_staff()%' from pg_policies where schemaname = 'public'
--     and tablename = 'notifications' and policyname = 'notifications_select_own') as only_staff_read_those,
--   public.get_shared_program('not-a-token') is null as junk_token_returns_null;
--
-- What was marked (no names):
-- select title, count(*) as programs from public.program_days where is_daily group by 1 order by 2 desc, 1;
--
-- begin; set local role anon; select count(*) from public.daily_checks; rollback;
-- (must fail: permission denied for table daily_checks)
-- -----------------------------------------------------------------------------
