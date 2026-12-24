-- =====================================================================
--  מניקות – database setup. Run ONCE in Supabase: SQL Editor → New query →
--  paste all of this → Run.
--
--  What it allows the public website (the "anon" key) to do:
--    * READ places whose status is 'approved' – nothing else.
--    * ADD a new place – it is always saved as 'pending' (hidden).
--  It does NOT allow the public to edit, delete, approve, or see pending places.
--  You approve places yourself in Table Editor → places → status = approved.
-- =====================================================================

create table if not exists public.places (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 2 and 120),
  city             text check (char_length(city) <= 60),
  address          text check (char_length(address) <= 200),
  floor_directions text check (char_length(floor_directions) <= 300),
  opening_hours    text check (char_length(opening_hours) <= 200),
  notes            text check (char_length(notes) <= 1000),
  lat              double precision check (lat between 29.3 and 33.5),   -- Israel
  lng              double precision check (lng between 34.2 and 35.95),
  changing_table   boolean,
  private_space    boolean,
  accessible       boolean,
  fathers_welcome  boolean,
  sink             boolean,
  seating          boolean,
  last_verified    date,
  status           text not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected')),
  created_at       timestamptz not null default now()
);

create index if not exists places_status_idx on public.places (status);

-- Row Level Security: with no policy, nobody (public) can do anything.
alter table public.places enable row level security;

-- Start from zero permissions for the public roles, then grant only what's needed.
revoke all on public.places from anon, authenticated;

-- Public may read only these columns (plus status, needed for the filter).
grant select (id, name, city, address, floor_directions, opening_hours, notes,
              lat, lng, changing_table, private_space, accessible, fathers_welcome,
              sink, seating, last_verified, status)
  on public.places to anon, authenticated;

-- Public may insert only these columns. status/id/created_at/last_verified
-- are NOT in the list, so a visitor can never set them: status is always 'pending'.
grant insert (name, city, address, floor_directions, opening_hours, notes,
              lat, lng, changing_table, private_space, accessible, fathers_welcome,
              sink, seating)
  on public.places to anon, authenticated;

drop policy if exists "public reads approved places" on public.places;
create policy "public reads approved places"
  on public.places for select
  to anon, authenticated
  using (status = 'approved');

drop policy if exists "public suggests new places" on public.places;
create policy "public suggests new places"
  on public.places for insert
  to anon, authenticated
  with check (status = 'pending');

-- No UPDATE or DELETE grants/policies exist for the public: only you,
-- through the Supabase dashboard, can change or remove places.
