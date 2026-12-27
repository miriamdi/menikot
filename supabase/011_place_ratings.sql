-- =====================================================================
--  מניקות – all the ratings of one place, for the ratings window.
--  Run after 010. Safe to run more than once.
--
--  Visitors can read place_reports only where the text was approved, so ratings
--  without text (or with text still waiting) were counted but could not be listed.
--  This gives every rating with its date; the text only if it was approved.
--  (The rating from whoever added the place is in places.rating.)
-- =====================================================================
create or replace function public.place_ratings(p_id uuid)
returns table (created_at timestamptz, rating smallint, comment text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.created_at, r.rating, case when r.comment_status = 'approved' then r.comment end
    from public.place_reports r
    join public.places p on p.id = r.place_id and p.status = 'approved'
   where r.place_id = p_id and r.rating is not null
   order by r.created_at desc;
$$;
revoke all on function public.place_ratings(uuid) from public;
grant execute on function public.place_ratings(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
