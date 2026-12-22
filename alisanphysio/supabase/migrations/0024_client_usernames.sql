-- 0024: usernames for clients, and a limit on wrong passwords.
-- Run manually AFTER 0023, in the Supabase SQL editor, as one script. It can be
-- run again without harm.
-- Deploying the app before this is safe: clients sign in with their email as
-- before, the share dialog keeps offering the private /p/ link, and wrong
-- passwords are not counted until this has run.
--
-- What it does
--   1. profiles.username: lower case letters and digits with single hyphens, at
--      least one hyphen, 3 to 60 characters, unique. "Berka Kadıoğlu" becomes
--      berka-kadioglu, the same name again berka-kadioglu-2, a single word
--      (Madonna) madonna-1. It is the client's address on the site
--      (trainwithalisan.com/berka-kadioglu) and their name when they sign in.
--   2. Every client with a name gets one now; a trigger gives new clients theirs
--      (and one without a name, as soon as they get a name). A later change of
--      the name leaves the username alone: links that were sent keep working.
--   3. The guard on profiles learns that only staff may change a username.
--      Row-level security on profiles is NOT changed: a client reads their own
--      row, staff read all, anon reads none, so nobody else can read one.
--   4. sign_in_tries counts wrong passwords: at most 8 in 15 minutes per
--      username and address, 40 a day per username. Addresses are stored as a
--      keyed hash, rows older than a day are removed. Only the app's server
--      (service_role) can touch the table or its function.
--
-- The rules for names live twice, here and in src/lib/username.ts (the staff's
-- suggestion). tests/fixtures/usernames.json is the shared list both must pass.
begin;

-- Names -----------------------------------------------------------------------

-- Turkish letters first, then letters no accent rule knows, then accents.
create or replace function public.username_from_name(p_name text)
returns text language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(lower(regexp_replace(normalize(
    replace(replace(replace(replace(replace(replace(replace(replace(
      translate(coalesce(p_name, ''), 'ıİğĞşŞçÇöÖüÜøØłŁđĐðÐ', 'iIgGsScCoOuUoOlLdDdD'),
      'æ', 'ae'), 'Æ', 'ae'), 'œ', 'oe'), 'Œ', 'oe'), 'ß', 'ss'), 'ẞ', 'ss'), 'þ', 'th'), 'Þ', 'th'),
    NFD), '[\u0300-\u036f''’`´]', '', 'g')), '[^a-z0-9]+', '-', 'g'), '-'), 60)
$$;

-- Addresses of the site itself (today's and likely ones). A username always has
-- a hyphen, so only names with one can meet.
create or replace function public.username_is_reserved(p_username text)
returns boolean language sql immutable set search_path = '' as $$
  select p_username = any (array[
    'about-us', 'apple-icon', 'contact-us', 'forgot-password', 'free-call', 'how-it-works',
    'log-in', 'log-out', 'membership-inactive', 'opengraph-image', 'privacy-policy',
    'reset-password', 'sign-in', 'sign-out', 'sign-up', 'terms-of-use', 'train-with-alisan',
    'twitter-image', 'well-known', 'zz-preview'
  ])
$$;

alter table public.profiles add column if not exists username text;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass
    and conname = 'profiles_username_key') then
    alter table public.profiles add constraint profiles_username_key unique (username);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass
    and conname = 'profiles_username_format') then
    alter table public.profiles add constraint profiles_username_format
      check (username is null or (username ~ '^[a-z0-9]+(-[a-z0-9]+)+$' and char_length(username) between 3 and 60));
  end if;
end $$;

-- The first free username for a name. Callers hold the lock below.
create or replace function public.free_username(p_name text, p_profile uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare base text; candidate text; n integer := 1;
begin
  base := coalesce(nullif(public.username_from_name(p_name), ''), 'client');
  candidate := rtrim(base, '-');
  if position('-' in candidate) = 0 then
    candidate := left(candidate, 58) || '-1';
  end if;
  while public.username_is_reserved(candidate)
    or exists (select 1 from public.profiles where username = candidate and id <> p_profile)
  loop
    n := n + 1;
    candidate := rtrim(left(base, 59 - length(n::text)), '-') || '-' || n;
  end loop;
  return candidate;
end $$;

-- A client with a name always has a username.
create or replace function public.profiles_set_username()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.username is not null then
    if public.username_is_reserved(new.username) then
      raise exception 'This username is reserved.' using errcode = '23514', constraint = 'profiles_username_format';
    end if;
    return new;
  end if;
  if new.role is distinct from 'client' or btrim(coalesce(new.full_name, '')) = '' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('profiles.username'));
  new.username := public.free_username(new.full_name, new.id);
  return new;
end $$;

-- Named to run after profiles_guard_privileged_columns (triggers run by name).
drop trigger if exists profiles_set_username on public.profiles;
create trigger profiles_set_username before insert or update on public.profiles
  for each row execute function public.profiles_set_username();

-- 0019's guard plus the username.
create or replace function public.profiles_guard_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only admins can change a user''s role.' using errcode = '42501';
  end if;
  if (new.membership is distinct from old.membership
    or new.membership_end_date is distinct from old.membership_end_date
    or new.nutrition_enabled is distinct from old.nutrition_enabled
    or new.username is distinct from old.username)
    and not public.is_staff() then
    raise exception 'Only staff can change this.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Clients who were here first keep the plain name.
do $$
declare p record;
begin
  perform pg_advisory_xact_lock(hashtext('profiles.username'));
  for p in select id, full_name from public.profiles
    where username is null and role = 'client' and btrim(coalesce(full_name, '')) <> ''
    order by created_at, id
  loop
    update public.profiles set username = public.free_username(p.full_name, p.id) where id = p.id;
  end loop;
end $$;

-- Wrong passwords ---------------------------------------------------------------

create table if not exists public.sign_in_tries (
  id           bigint generated always as identity primary key,
  username     text not null check (char_length(username) between 1 and 200),
  address_hash text not null check (char_length(address_hash) between 1 and 128),
  created_at   timestamptz not null default now()
);
create index if not exists sign_in_tries_username_idx on public.sign_in_tries (username, created_at desc);
create index if not exists sign_in_tries_created_idx on public.sign_in_tries (created_at);

-- No policy at all: anon and authenticated reach nothing, even with a grant.
alter table public.sign_in_tries enable row level security;
revoke all on public.sign_in_tries from public, anon, authenticated;
grant select, insert, delete on public.sign_in_tries to service_role;

-- Counts a try BEFORE the password is checked, so many at once cannot slip
-- through; the app removes the row again when the password was right.
-- Returns the row's id, or null when it is time to wait: 8 in 15 minutes for one
-- name from one address, 30 in 15 minutes from one address for all names, 40 a
-- day for one username. A typed email ('email:...') has no daily limit over all
-- addresses: with one, a stranger could keep staff out of their own admin area.
create or replace function public.begin_sign_in_try(p_username text, p_address_hash text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare try_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('sign_in_tries:' || p_username));
  delete from public.sign_in_tries where created_at < now() - interval '1 day';
  if (p_username not like 'email:%'
      and (select count(*) from public.sign_in_tries where username = p_username) >= 40)
    or (select count(*) from public.sign_in_tries where username = p_username
      and address_hash = p_address_hash and created_at > now() - interval '15 minutes') >= 8
    or (select count(*) from public.sign_in_tries
      where address_hash = p_address_hash and created_at > now() - interval '15 minutes') >= 30 then
    return null;
  end if;
  insert into public.sign_in_tries (username, address_hash) values (p_username, p_address_hash)
    returning id into try_id;
  return try_id;
end $$;

-- None of these is an API for the browser.
revoke all on function public.username_from_name(text) from public, anon, authenticated;
revoke all on function public.username_is_reserved(text) from public, anon, authenticated;
revoke all on function public.free_username(text, uuid) from public, anon, authenticated;
revoke all on function public.profiles_set_username() from public, anon, authenticated;
revoke all on function public.begin_sign_in_try(text, text) from public, anon, authenticated;
grant execute on function public.begin_sign_in_try(text, text) to service_role;

commit;

-- -----------------------------------------------------------------------------
-- Verification (run after the migration; run each statement on its own: the SQL
-- editor only shows the last result of a run). Every boolean should be true.
--
-- select
--   (select count(*) = 0 from public.profiles where role = 'client'
--     and btrim(coalesce(full_name, '')) <> '' and username is null) as every_named_client_has_one,
--   exists(select 1 from pg_constraint where conname = 'profiles_username_key' and contype = 'u') as username_unique,
--   exists(select 1 from pg_constraint where conname = 'profiles_username_format' and contype = 'c') as username_format,
--   exists(select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass
--     and tgname = 'profiles_set_username' and not tgisinternal) as new_clients_get_one,
--   (select prosrc like '%new.username%' from pg_proc
--     where oid = 'public.profiles_guard_privileged_columns()'::regprocedure) as clients_cannot_change_it,
--   (select relrowsecurity from pg_class where oid = 'public.sign_in_tries'::regclass) as tries_rls_on,
--   not has_table_privilege('anon', 'public.sign_in_tries', 'select')
--     and not has_table_privilege('authenticated', 'public.sign_in_tries', 'select') as tries_closed,
--   not has_function_privilege('anon', 'public.begin_sign_in_try(text,text)', 'execute')
--     and not has_function_privilege('authenticated', 'public.begin_sign_in_try(text,text)', 'execute') as counter_closed,
--   has_function_privilege('service_role', 'public.begin_sign_in_try(text,text)', 'execute') as server_can_count;
--
-- The names, to read through once (they are the clients' addresses):
-- select full_name, username from public.profiles where username is not null order by username;
--
-- begin; set local role anon; select count(*) as anon_visible_profiles from public.profiles; rollback;
-- (must be 0)
-- -----------------------------------------------------------------------------
