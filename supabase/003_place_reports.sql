-- =====================================================================
--  מניקות – stage 4: rate an existing place / report that something changed.
--  Run after setup.sql and 002_add_place_form.sql. Safe to run more than once.
--
--  * Every rating or change is saved as its own dated row in place_reports.
--  * Ratings and yes/no changes update the place immediately.
--  * Free text is saved but stays hidden until you approve it:
--    Table Editor → place_reports → comment_status = approved.
-- =====================================================================

-- ---------- new place fields ----------
alter table public.places
  add column if not exists experience      text,                     -- "how was it?" from whoever added the place
  add column if not exists rating_avg      numeric(2,1),             -- average of all ratings
  add column if not exists rating_count    integer not null default 0,
  add column if not exists info_updated_at date;                     -- last rating / change by a visitor

alter table public.places drop constraint if exists places_experience_chk;
alter table public.places add constraint places_experience_chk check (char_length(experience) <= 1000);

grant select (experience, rating_avg, rating_count, info_updated_at) on public.places to anon, authenticated;
grant insert (experience) on public.places to anon, authenticated;

-- ---------- one dated row per rating / change ----------
create table if not exists public.place_reports (
  id             uuid primary key default gen_random_uuid(),
  place_id       uuid not null references public.places (id) on delete cascade,
  created_at     timestamptz not null default now(),
  rating         smallint check (rating between 1 and 5),
  comment        text check (char_length(comment) <= 1000),
  comment_status text not null default 'pending'
                 check (comment_status in ('pending', 'approved', 'rejected')),
  changes        jsonb not null default '{}'   -- {"needs_key": {"from": true, "to": false}}
);
create index if not exists place_reports_place_idx on public.place_reports (place_id, created_at desc);

alter table public.place_reports enable row level security;
revoke all on public.place_reports from anon, authenticated;
grant select (id, place_id, created_at, rating, comment, comment_status)
  on public.place_reports to anon, authenticated;

drop policy if exists "public reads approved comments" on public.place_reports;
create policy "public reads approved comments"
  on public.place_reports for select
  to anon, authenticated
  using (comment_status = 'approved');

-- ---------- the only way the public can report ----------
-- A null parameter means "not answered / not changed".
create or replace function public.report_place(
  p_id             uuid,
  p_rating         smallint default null,
  p_comment        text     default null,
  p_has_lock       boolean  default null,
  p_needs_key      boolean  default null,
  p_seating_type   text     default null,
  p_cleanliness    smallint default null,
  p_changing_table boolean  default null,
  p_sink           boolean  default null,
  p_private_space  boolean  default null,
  p_accessible     boolean  default null
)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row   public.places%rowtype;
  old_json  jsonb;
  new_vals  jsonb;
  diff      jsonb;
  remark    text := nullif(btrim(p_comment), '');
  today     date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  select * into old_row from public.places where id = p_id and status = 'approved' for update;
  if not found then
    return null;
  end if;

  old_json := to_jsonb(old_row);
  new_vals := jsonb_strip_nulls(jsonb_build_object(
    'has_lock', p_has_lock, 'needs_key', p_needs_key, 'seating_type', p_seating_type,
    'cleanliness', p_cleanliness, 'changing_table', p_changing_table, 'sink', p_sink,
    'private_space', p_private_space, 'accessible', p_accessible));

  -- keep only real changes, with the previous value so they can be undone
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', old_json -> n.key, 'to', n.value)), '{}')
    into diff
    from jsonb_each(new_vals) n
   where n.value is distinct from old_json -> n.key;

  if p_rating is null and remark is null and new_vals = '{}'::jsonb then
    raise exception 'empty report' using errcode = '22023';
  end if;

  insert into public.place_reports (place_id, rating, comment, changes)
  values (p_id, p_rating, remark, diff);

  update public.places p set
    has_lock       = coalesce(p_has_lock, p.has_lock),
    needs_key      = coalesce(p_needs_key, p.needs_key),
    seating_type   = coalesce(p_seating_type, p.seating_type),
    seating        = case when p_seating_type is null then p.seating else p_seating_type <> 'none' end,
    cleanliness    = coalesce(p_cleanliness, p.cleanliness),
    changing_table = coalesce(p_changing_table, p.changing_table),
    sink           = coalesce(p_sink, p.sink),
    private_space  = coalesce(p_private_space, p.private_space),
    accessible     = coalesce(p_accessible, p.accessible),
    info_updated_at = today,
    (rating_avg, rating_count) = (
      select round(avg(r.v), 1), count(r.v)
        from (select rating as v from public.place_reports where place_id = p_id
              union all
              select old_row.rating) r)
  where p.id = p_id;

  return today;
end;
$$;
revoke all on function public.report_place(uuid, smallint, text, boolean, boolean, text, smallint, boolean, boolean, boolean, boolean) from public;
grant execute on function public.report_place(uuid, smallint, text, boolean, boolean, text, smallint, boolean, boolean, boolean, boolean) to anon, authenticated;

-- make the new columns and function visible to the website's API right away
notify pgrst, 'reload schema';
