-- =====================================================================
--  מניקות – how many times each place was opened on the site.
--  Run after 006. Safe to run more than once.
--  Only a number is stored: nothing about who viewed.
-- =====================================================================
alter table public.places add column if not exists view_count integer not null default 0;
grant select (view_count) on public.places to anon, authenticated;

create or replace function public.add_view(p_id uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  update public.places set view_count = view_count + 1
   where id = p_id and status = 'approved'
  returning view_count;
$$;
revoke all on function public.add_view(uuid) from public;
grant execute on function public.add_view(uuid) to anon, authenticated;

-- wording: the site speaks to women
update public.places set notes = replace(notes, 'אם מכניסים עגלה', 'אם מכניסות עגלה')
 where name = 'קניון מלחה';

notify pgrst, 'reload schema';
