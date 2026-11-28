-- =============================================================================
-- 2026-11 video backfill: move per-row YouTube videos into the exercise library
-- =============================================================================
--
-- NOT a migration. Run by hand in the Supabase SQL editor, one section at a
-- time, in order: 1 (read only) → review → 2 (writes, in a transaction) → 3
-- (read only). Each section starts by (re)creating the same session-only helper
-- pg_temp.twa_youtube_id(), so a section also works when it is run on its own.
--
-- Why: until Prompt 3C a video pasted into a programme row was stored on the
-- row (exercises.media_url / day_template_exercises.media_url) even when the
-- library entry had no video. From now on the first video goes to the library
-- (exercise_library.youtube_url) and rows keep media_url only for a deliberate
-- "only this client" video.
--
-- What section 2 does:
--   a) For each library entry WITHOUT a video: when every row linked to it
--      (client programmes + saved days, deleted saved days included) that has a
--      YouTube video of its own uses ONE and the same video id, that video
--      becomes the library video. Entries whose rows use several different
--      videos are left alone: section 1 lists them so Alişan can choose.
--   b) Then, for EVERY library entry with a video, rows whose own video is that
--      same video id get media_url = null. They keep showing the same video
--      (through the library), so nothing changes for clients. This also clears
--      older rows whose override already equalled the library link.
--   Non-YouTube links (a "Watch demo" Vimeo link…) are never touched.
--   No trigger fires on these columns (day_templates.updated_at only follows
--   title / source_label), so saved days do not look "edited".
--
-- The id rule mirrors src/lib/youtube.ts parseYouTubeId(): watch?v=ID,
-- youtu.be/ID, youtube.com/(embed|shorts|live|v|e)/ID, youtube-nocookie.com/
-- embed/ID, or a bare 11-character id; "videoseries" / "live_stream" are not ids.


-- =============================================================================
-- 1. CANDIDATES (read only)
-- =============================================================================
create or replace function pg_temp.twa_youtube_id(url text) returns text
language sql immutable as $fn$
  select case
    when v is null or v in ('videoseries', 'live_stream') then null
    else v
  end
  from (
    select case
      when btrim(coalesce(url, '')) ~ '^[A-Za-z0-9_-]{11}$' then btrim(url)
      else (regexp_match(
        coalesce(url, ''),
        '(?:^|[^A-Za-z0-9-])(?:youtube\.com/(?:watch\?(?:[^#[:space:]]*&)?v=|(?:embed|shorts|live|v|e)/)|youtu\.be/|youtube-nocookie\.com/embed/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])',
        'i'
      ))[1]
    end as v
  ) parsed
$fn$;

-- One line per (library entry without a video, distinct own video it is used
-- with). An entry with more than one line is a CONFLICT: section 2 skips it.
with uses as (
  select e.library_id, pg_temp.twa_youtube_id(e.media_url) as video_id,
         'programme' as source, e.program_id as owner_id
  from public.exercises e
  where e.library_id is not null and e.media_url is not null
  union all
  select d.library_id, pg_temp.twa_youtube_id(d.media_url),
         'saved day', d.template_id
  from public.day_template_exercises d
  where d.library_id is not null and d.media_url is not null
)
select
  l.id                                               as library_id,
  l.name                                             as exercise,
  u.video_id,
  'https://www.youtube.com/watch?v=' || u.video_id   as video_url,
  count(*) filter (where u.source = 'programme')     as programme_rows,
  count(distinct u.owner_id) filter (where u.source = 'programme') as programmes,
  count(*) filter (where u.source = 'saved day')     as saved_day_rows,
  count(distinct u.owner_id) filter (where u.source = 'saved day') as saved_days,
  count(*) over (partition by l.id)                  as distinct_videos_for_entry,
  case when count(*) over (partition by l.id) > 1 then 'CONFLICT: skipped' else 'will be backfilled' end as plan
from uses u
join public.exercise_library l on l.id = u.library_id
where u.video_id is not null
  and nullif(btrim(coalesce(l.youtube_url, '')), '') is null
group by l.id, l.name, u.video_id
order by distinct_videos_for_entry desc, l.name, count(*) desc;


-- =============================================================================
-- 2. BACKFILL (writes; one transaction: run the whole section, then COMMIT,
--    or replace COMMIT with ROLLBACK for a dry run)
-- =============================================================================
begin;

create or replace function pg_temp.twa_youtube_id(url text) returns text
language sql immutable as $fn$
  select case
    when v is null or v in ('videoseries', 'live_stream') then null
    else v
  end
  from (
    select case
      when btrim(coalesce(url, '')) ~ '^[A-Za-z0-9_-]{11}$' then btrim(url)
      else (regexp_match(
        coalesce(url, ''),
        '(?:^|[^A-Za-z0-9-])(?:youtube\.com/(?:watch\?(?:[^#[:space:]]*&)?v=|(?:embed|shorts|live|v|e)/)|youtu\.be/|youtube-nocookie\.com/embed/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])',
        'i'
      ))[1]
    end as v
  ) parsed
$fn$;

-- 2a. Library entries without a video, used with exactly ONE distinct video id.
with uses as (
  select e.library_id, pg_temp.twa_youtube_id(e.media_url) as video_id
  from public.exercises e
  where e.library_id is not null and e.media_url is not null
  union all
  select d.library_id, pg_temp.twa_youtube_id(d.media_url)
  from public.day_template_exercises d
  where d.library_id is not null and d.media_url is not null
),
single as (
  select u.library_id, min(u.video_id) as video_id
  from uses u
  join public.exercise_library l on l.id = u.library_id
  where u.video_id is not null
    and nullif(btrim(coalesce(l.youtube_url, '')), '') is null
  group by u.library_id
  having count(distinct u.video_id) = 1
)
update public.exercise_library l
set youtube_url = 'https://www.youtube.com/watch?v=' || s.video_id
from single s
where l.id = s.library_id
  and nullif(btrim(coalesce(l.youtube_url, '')), '') is null
returning l.id as library_id, l.name as exercise, l.youtube_url;

-- 2b. Rows whose own video is the library's video: the library plays it, the row keeps no copy.
update public.exercises e
set media_url = null
from public.exercise_library l
where e.library_id = l.id
  and e.media_url is not null
  and pg_temp.twa_youtube_id(e.media_url) is not null
  and pg_temp.twa_youtube_id(e.media_url) = pg_temp.twa_youtube_id(l.youtube_url)
returning e.id as exercise_row, e.program_id, l.name as exercise;

update public.day_template_exercises d
set media_url = null
from public.exercise_library l
where d.library_id = l.id
  and d.media_url is not null
  and pg_temp.twa_youtube_id(d.media_url) is not null
  and pg_temp.twa_youtube_id(d.media_url) = pg_temp.twa_youtube_id(l.youtube_url)
returning d.id as saved_day_row, d.template_id, l.name as exercise;

commit;


-- =============================================================================
-- 3. VERIFICATION (read only). Expected after section 2:
--    redundant_programme_rows = 0, redundant_saved_day_rows = 0,
--    backfillable_entries_left = 0; conflicts_left = the CONFLICT entries of
--    section 1 (decide those by hand in the library).
-- =============================================================================
create or replace function pg_temp.twa_youtube_id(url text) returns text
language sql immutable as $fn$
  select case
    when v is null or v in ('videoseries', 'live_stream') then null
    else v
  end
  from (
    select case
      when btrim(coalesce(url, '')) ~ '^[A-Za-z0-9_-]{11}$' then btrim(url)
      else (regexp_match(
        coalesce(url, ''),
        '(?:^|[^A-Za-z0-9-])(?:youtube\.com/(?:watch\?(?:[^#[:space:]]*&)?v=|(?:embed|shorts|live|v|e)/)|youtu\.be/|youtube-nocookie\.com/embed/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])',
        'i'
      ))[1]
    end as v
  ) parsed
$fn$;

with uses as (
  select e.library_id, pg_temp.twa_youtube_id(e.media_url) as video_id
  from public.exercises e
  where e.library_id is not null and e.media_url is not null
  union all
  select d.library_id, pg_temp.twa_youtube_id(d.media_url)
  from public.day_template_exercises d
  where d.library_id is not null and d.media_url is not null
),
open_entries as (
  select u.library_id, count(distinct u.video_id) as videos
  from uses u
  join public.exercise_library l on l.id = u.library_id
  where u.video_id is not null
    and nullif(btrim(coalesce(l.youtube_url, '')), '') is null
  group by u.library_id
)
select
  (select count(*) from public.exercises e join public.exercise_library l on l.id = e.library_id
    where pg_temp.twa_youtube_id(e.media_url) is not null
      and pg_temp.twa_youtube_id(e.media_url) = pg_temp.twa_youtube_id(l.youtube_url)) as redundant_programme_rows,
  (select count(*) from public.day_template_exercises d join public.exercise_library l on l.id = d.library_id
    where pg_temp.twa_youtube_id(d.media_url) is not null
      and pg_temp.twa_youtube_id(d.media_url) = pg_temp.twa_youtube_id(l.youtube_url)) as redundant_saved_day_rows,
  (select count(*) from open_entries where videos = 1) as backfillable_entries_left,
  (select count(*) from open_entries where videos > 1) as conflicts_left,
  (select count(*) from public.exercise_library where nullif(btrim(coalesce(youtube_url, '')), '') is not null) as library_entries_with_video,
  (select count(*) from public.exercise_library where nullif(btrim(coalesce(youtube_url, '')), '') is null) as library_entries_without_video;

-- Rows that still carry their own video, per library entry (deliberate
-- "only this client" videos, conflicts, or rows not linked to the library).
select l.name as exercise,
       count(*) filter (where pg_temp.twa_youtube_id(e.media_url) is not null) as own_videos_in_programmes
from public.exercises e
join public.exercise_library l on l.id = e.library_id
where e.media_url is not null
group by l.name
order by own_videos_in_programmes desc, l.name
limit 50;
