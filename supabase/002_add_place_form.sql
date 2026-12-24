-- =====================================================================
--  מניקות – stage 3: "add a place" form, "I've been here", photos.
--  Safe to run more than once.
-- =====================================================================

-- ---------- new place fields ----------
alter table public.places
  add column if not exists has_lock     boolean,                 -- door can be locked
  add column if not exists needs_key    boolean,                 -- must ask staff for key / permission
  add column if not exists seating_type text,                    -- couch | armchair | chair | none
  add column if not exists cleanliness  smallint,                -- 1 dirty, 2 so-so, 3 clean
  add column if not exists rating       smallint,                -- 1–5 hearts
  add column if not exists photos       text[] not null default '{}',
  add column if not exists last_used    date,                    -- updated by "I've been here"
  add column if not exists visit_count  integer not null default 0;

alter table public.places drop constraint if exists places_seating_type_chk;
alter table public.places add constraint places_seating_type_chk
  check (seating_type in ('couch', 'armchair', 'chair', 'none'));
alter table public.places drop constraint if exists places_cleanliness_chk;
alter table public.places add constraint places_cleanliness_chk check (cleanliness between 1 and 3);
alter table public.places drop constraint if exists places_rating_chk;
alter table public.places add constraint places_rating_chk check (rating between 1 and 5);
-- up to 4 photos, each must be a file name the site itself generated: uploads/<uuid>.jpg
alter table public.places drop constraint if exists places_photos_chk;
alter table public.places add constraint places_photos_chk check (
  cardinality(photos) <= 4 and
  array_to_string(photos, ',') ~ '^(uploads/[0-9a-f-]{36}\.jpg(,uploads/[0-9a-f-]{36}\.jpg)*)?$'
);

-- ---------- public permissions for the new columns ----------
grant select (has_lock, needs_key, seating_type, cleanliness, rating, photos, last_used, visit_count)
  on public.places to anon, authenticated;
-- visitors may fill these when suggesting a place (NOT last_used / visit_count / status)
grant insert (has_lock, needs_key, seating_type, cleanliness, rating, photos)
  on public.places to anon, authenticated;

-- ---------- "I've been here" ----------
-- The only way the public can change an existing place: set last_used to today
-- and add 1 to the count, and only for an approved place.
create or replace function public.mark_visited(p_id uuid)
returns date
language sql
security definer
set search_path = ''
as $$
  update public.places
     set last_used = current_date, visit_count = visit_count + 1
   where id = p_id and status = 'approved'
  returning last_used;
$$;
revoke all on function public.mark_visited(uuid) from public;
grant execute on function public.mark_visited(uuid) to anon, authenticated;

-- ---------- photo storage ----------
-- Public bucket (photos are shown on the site), JPEG only, max 3 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('place-photos', 'place-photos', true, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

-- Visitors may only ADD a new file named uploads/<uuid>.jpg. No listing, replacing or deleting.
drop policy if exists "public uploads place photos" on storage.objects;
create policy "public uploads place photos"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'place-photos'
    and name ~ '^uploads/[0-9a-f-]{36}\.jpg$'
  );
