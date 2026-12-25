-- =====================================================================
--  מניקות – remember the exact time of the last update, not only the day,
--  so "sort by last update" is exact. Run after 007. Safe to run more than once.
--
--  An update = a rating, a change, a comment or "I've been here".
--  Opening a place (view count) and admin edits do not count.
-- =====================================================================
alter table public.places add column if not exists updated_at timestamptz;

-- Existing places: the best time we know. Ratings and changes have an exact time;
-- an old "I've been here" only has a day, so it counts from the start of that day.
update public.places p
   set updated_at = greatest(
         p.created_at,
         (select max(r.created_at) from public.place_reports r where r.place_id = p.id),
         p.info_updated_at::timestamp at time zone 'Asia/Jerusalem',
         p.last_used::timestamp at time zone 'Asia/Jerusalem')
 where p.updated_at is null;

alter table public.places alter column updated_at set default now();

-- Visitors may read it, but not set it.
grant select (updated_at) on public.places to anon, authenticated;

-- report_place() always writes info_updated_at and mark_visited() always writes last_used,
-- so this runs for every rating, change, comment and visit, even twice on the same day.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_updated_at() from public, anon, authenticated;

drop trigger if exists places_touch_updated_at on public.places;
create trigger places_touch_updated_at
  before update of info_updated_at, last_used on public.places
  for each row execute function public.touch_updated_at();

notify pgrst, 'reload schema';
