-- =====================================================================
--  מניקות – show when a place was added and who uploaded it.
--  Run after 003_place_reports.sql. Safe to run more than once.
-- =====================================================================
alter table public.places add column if not exists uploaded_by text;
alter table public.places drop constraint if exists places_uploaded_by_chk;
alter table public.places add constraint places_uploaded_by_chk check (char_length(uploaded_by) <= 120);

-- Visitors may read both, but not set them (created_at is filled in automatically).
grant select (created_at, uploaded_by) on public.places to anon, authenticated;

-- The first list, imported in one go on 24.12.2026.
update public.places
   set uploaded_by = 'שרשור פייסבוק ראשוני'
 where uploaded_by is null
   and created_at = '2026-12-24 19:21:13.882118+00';

notify pgrst, 'reload schema';
