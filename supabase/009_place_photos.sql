-- =====================================================================
--  מניקות – visitors can add photos to a place that is already on the map.
--  Run after 008. Safe to run more than once.
--
--  New photos wait in place_photos, where only the admin can see them.
--  Publishing one (admin.html → תמונות) adds it to the place.
-- =====================================================================
create table if not exists public.place_photos (
  id         uuid primary key default gen_random_uuid(),
  place_id   uuid not null references public.places (id) on delete cascade,
  path       text not null unique check (path ~ '^uploads/[0-9a-f-]{36}\.jpg$'),
  status     text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now()
);
create index if not exists place_photos_status_idx on public.place_photos (status, created_at desc);

-- Visitors have no direct access at all; the admin may read and delete.
alter table public.place_photos enable row level security;
revoke all on public.place_photos from anon, authenticated;
grant select, delete on public.place_photos to authenticated;
drop policy if exists "admin reads place photos" on public.place_photos;
create policy "admin reads place photos" on public.place_photos
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin deletes place photos" on public.place_photos;
create policy "admin deletes place photos" on public.place_photos
  for delete to authenticated using ((select public.is_admin()));

-- A place may now hold up to 20 photos, but a visitor who suggests a new place still sends up to 4.
alter table public.places drop constraint if exists places_photos_chk;
alter table public.places add constraint places_photos_chk check (
  cardinality(photos) <= 20 and
  array_to_string(photos, ',') ~ '^(uploads/[0-9a-f-]{36}\.jpg(,uploads/[0-9a-f-]{36}\.jpg)*)?$'
);
drop policy if exists "public suggests new places" on public.places;
create policy "public suggests new places"
  on public.places for insert
  to anon, authenticated
  with check (status = 'pending' and cardinality(photos) <= 4);

-- ---------- the only way the public can add photos (already uploaded files, 1 to 4) ----------
create or replace function public.add_place_photos(p_id uuid, p_paths text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  place_name text;
  today_count integer;
begin
  if p_paths is null or cardinality(p_paths) not between 1 and 4 then
    raise exception 'send 1 to 4 photos' using errcode = '22023';
  end if;
  select name into place_name from public.places where id = p_id and status = 'approved';
  if not found then return null; end if;

  select count(*) into today_count from public.place_photos where created_at > now() - interval '1 day';
  if today_count >= 200 then
    raise exception 'too many photos today' using errcode = '54000';
  end if;
  -- a photo that already belongs to a place can't be sent again (deleting it here would delete it there)
  if exists (select 1 from public.places where photos && p_paths) then
    raise exception 'photo already used' using errcode = '23505';
  end if;

  insert into public.place_photos (place_id, path) select p_id, unnest(p_paths);
  update public.places set info_updated_at = (now() at time zone 'Asia/Jerusalem')::date where id = p_id;

  if today_count < 40 then   -- if someone floods the form, stop emailing (the photos are still saved)
    begin
      perform private.email_admin('תמונות חדשות: ' || place_name, array[
        'מקום: ' || place_name, 'תמונות: ' || cardinality(p_paths)]);
    exception when others then   -- an email problem must never lose a photo
      raise warning 'photo email failed: %', sqlerrm;
    end;
  end if;
  return cardinality(p_paths);
end;
$$;
revoke all on function public.add_place_photos(uuid, text[]) from public;
grant execute on function public.add_place_photos(uuid, text[]) to anon, authenticated;

-- ---------- admin: publish one photo ----------
create or replace function public.approve_place_photo(p_photo uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  ph public.place_photos%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  update public.place_photos set status = 'approved' where id = p_photo and status = 'pending' returning * into ph;
  if not found then return false; end if;
  update public.places set photos = array_append(photos, ph.path) where id = ph.place_id;
  return true;
end;
$$;
revoke all on function public.approve_place_photo(uuid) from public, anon;
grant execute on function public.approve_place_photo(uuid) to authenticated;

notify pgrst, 'reload schema';
