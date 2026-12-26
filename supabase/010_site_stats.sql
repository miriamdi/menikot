-- =====================================================================
--  מניקות – numbers for the admin statistics (admin.html → סטטיסטיקה).
--  Run after 009. Safe to run more than once.
--
--  Only totals per hour / per day are stored. Nothing about who visited:
--  no IP address, no id, no location. Only the admin can read them.
-- =====================================================================
create table if not exists public.site_visits (
  day          date     not null,                         -- Israel time
  hour         smallint not null check (hour between 0 and 23),
  opens        integer  not null default 0,               -- every time the map page was opened
  visits       integer  not null default 0,               -- once a day per browser
  new_visitors integer  not null default 0,               -- browsers that were never here before
  phones       integer  not null default 0,               -- visits from a touch screen
  primary key (day, hour)
);
create table if not exists public.place_views (
  place_id uuid    not null references public.places (id) on delete cascade,
  day      date    not null,
  views    integer not null default 0,
  primary key (place_id, day)
);
create index if not exists place_views_day_idx on public.place_views (day);

-- Nobody reads or writes these directly; only the functions below do.
alter table public.site_visits enable row level security;
alter table public.place_views enable row level security;
revoke all on public.site_visits, public.place_views from anon, authenticated;

-- ---------- count one opening of the map page ----------
create or replace function public.count_visit(p_first boolean, p_new boolean, p_phone boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.site_visits as v (day, hour, opens, visits, new_visitors, phones)
  select (t.now_il)::date, extract(hour from t.now_il)::smallint, 1,
         (coalesce(p_first, false))::integer,
         (coalesce(p_first and p_new, false))::integer,
         (coalesce(p_first and p_phone, false))::integer
    from (select now() at time zone 'Asia/Jerusalem' as now_il) t
  on conflict (day, hour) do update set
    opens        = v.opens + 1,
    visits       = v.visits + excluded.visits,
    new_visitors = v.new_visitors + excluded.new_visitors,
    phones       = v.phones + excluded.phones;
$$;
revoke all on function public.count_visit(boolean, boolean, boolean) from public;
grant execute on function public.count_visit(boolean, boolean, boolean) to anon, authenticated;

-- ---------- a view of a place is now also counted per day ----------
create or replace function public.add_view(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  total integer;
begin
  update public.places set view_count = view_count + 1
   where id = p_id and status = 'approved'
  returning view_count into total;
  if found then
    insert into public.place_views as v (place_id, day, views)
    values (p_id, (now() at time zone 'Asia/Jerusalem')::date, 1)
    on conflict (place_id, day) do update set views = v.views + 1;
  end if;
  return total;
end;
$$;
revoke all on function public.add_view(uuid) from public;
grant execute on function public.add_view(uuid) to anon, authenticated;

-- ---------- everything the statistics tab shows, for the last p_days days ----------
create or replace function public.admin_stats(p_days integer default 30)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  since date := today - (least(greatest(coalesce(p_days, 30), 1), 366) - 1);
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'counting_since', (select min(day) from public.site_visits),
    'days', (
      select jsonb_agg(jsonb_build_object(
               'day', d.day,
               'opens', coalesce(s.opens, 0), 'visits', coalesce(s.visits, 0),
               'new_visitors', coalesce(s.new_visitors, 0), 'phones', coalesce(s.phones, 0),
               'views', coalesce(v.views, 0),
               'ratings', coalesce(r.ratings, 0), 'comments', coalesce(r.comments, 0),
               'places', coalesce(p.places, 0), 'photos', coalesce(f.photos, 0)) order by d.day)
        from (select g::date as day
                from generate_series(since::timestamp, today::timestamp, interval '1 day') g) d
        left join (select day, sum(opens) as opens, sum(visits) as visits,
                          sum(new_visitors) as new_visitors, sum(phones) as phones
                     from public.site_visits where day >= since group by day) s on s.day = d.day
        left join (select day, sum(views) as views
                     from public.place_views where day >= since group by day) v on v.day = d.day
        left join (select (created_at at time zone 'Asia/Jerusalem')::date as day,
                          count(rating) as ratings, count(comment) as comments
                     from public.place_reports group by 1) r on r.day = d.day
        left join (select (created_at at time zone 'Asia/Jerusalem')::date as day, count(*) as places
                     from public.places group by 1) p on p.day = d.day
        left join (select (created_at at time zone 'Asia/Jerusalem')::date as day, count(*) as photos
                     from public.place_photos group by 1) f on f.day = d.day),
    'hours', (
      select jsonb_agg(coalesce(s.visits, 0) order by h.hour)
        from generate_series(0, 23) as h(hour)
        left join (select hour, sum(visits) as visits
                     from public.site_visits where day >= since group by hour) s on s.hour = h.hour),
    'top_places', (
      select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'city', t.city, 'views', t.views)
                                order by t.views desc, t.name), '[]')
        from (select p.name, p.city, sum(v.views) as views
                from public.place_views v join public.places p on p.id = v.place_id
               where v.day >= since
               group by p.id, p.name, p.city
               order by views desc, p.name
               limit 10) t));
end;
$$;
revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;

notify pgrst, 'reload schema';
