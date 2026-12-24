-- =====================================================================
--  מניקות – admin page (admin.html) + email about every new submission.
--  Run after 005. Safe to run more than once.
--
--  Private values are NOT in this file. Set them once in the SQL Editor:
--    insert into private.settings (key, value) values
--      ('admin_email',    'you@example.com'),   -- lowercase; the only admin
--      ('resend_api_key', 're_...')             -- from resend.com
--    on conflict (key) do update set value = excluded.value;
--  Without the Resend key everything still works, only without emails.
-- =====================================================================
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.settings (key text primary key, value text not null);
alter table private.settings enable row level security;
revoke all on private.settings from public, anon, authenticated;
insert into private.settings (key, value) values ('site_url', 'https://menikot.netlify.app/')
on conflict (key) do nothing;

-- ---------- who is the admin ----------
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.settings
     where key = 'admin_email' and lower(value) = lower(auth.jwt() ->> 'email'));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- admin permissions (row level security keeps everyone else out) ----------
grant select, update, delete on public.places, public.place_reports to authenticated;

drop policy if exists "admin reads all places" on public.places;
create policy "admin reads all places" on public.places
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin edits places" on public.places;
create policy "admin edits places" on public.places
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "admin deletes places" on public.places;
create policy "admin deletes places" on public.places
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "admin reads all reports" on public.place_reports;
create policy "admin reads all reports" on public.place_reports
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "admin edits reports" on public.place_reports;
create policy "admin edits reports" on public.place_reports
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "admin deletes reports" on public.place_reports;
create policy "admin deletes reports" on public.place_reports
  for delete to authenticated using ((select public.is_admin()));

drop policy if exists "admin sees place photos" on storage.objects;
create policy "admin sees place photos" on storage.objects
  for select to authenticated using (bucket_id = 'place-photos' and (select public.is_admin()));
drop policy if exists "admin deletes place photos" on storage.objects;
create policy "admin deletes place photos" on storage.objects
  for delete to authenticated using (bucket_id = 'place-photos' and (select public.is_admin()));

-- ---------- email ----------
create or replace function private.esc(t text)
returns text language sql immutable set search_path = ''
as $$ select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'); $$;

create or replace function private.email_admin(p_subject text, p_lines text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  api_key text := (select value from private.settings where key = 'resend_api_key');
  target  text := (select value from private.settings where key = 'admin_email');
  site    text := (select value from private.settings where key = 'site_url');
  recent  integer;
begin
  if api_key is null or target is null then return; end if;
  -- if someone floods the form, stop emailing after 40 submissions a day (they are still saved)
  select (select count(*) from public.places where created_at > now() - interval '1 day' and status = 'pending')
       + (select count(*) from public.place_reports where created_at > now() - interval '1 day')
    into recent;
  if recent > 40 then return; end if;

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'מניקות <onboarding@resend.dev>',
      'to', jsonb_build_array(target),
      'subject', regexp_replace(p_subject, '\s+', ' ', 'g'),
      'html', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
           || (select coalesce(string_agg('<p style="white-space:pre-wrap;margin:0 0 8px">' || private.esc(l) || '</p>', ''), '')
                 from unnest(p_lines) l where l is not null)
           || '<p><a href="' || site || 'admin.html">לעריכה ואישור</a></p></div>'));
end;
$$;

create or replace function private.notify_new_place()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'pending' then
    perform private.email_admin('מקום חדש: ' || new.name, array[
      'שם: ' || new.name,
      'כתובת: ' || new.address,
      'איך מגיעים: ' || new.floor_directions,
      'הסבר: ' || new.notes,
      'חוויה: ' || new.experience,
      'דירוג: ' || new.rating || ' מתוך 5',
      'ניקיון: ' || (array['לא נקי', 'ככה ככה', 'נקי'])[new.cleanliness],
      case when cardinality(new.photos) > 0 then 'תמונות: ' || cardinality(new.photos) end]);
  end if;
  return new;
exception when others then   -- an email problem must never lose a submission
  raise warning 'notify_new_place failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function private.notify_new_report()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare place_name text;
begin
  if new.comment is not null then
    select name into place_name from public.places where id = new.place_id;
    perform private.email_admin('תגובה חדשה: ' || coalesce(place_name, '?'), array[
      'מקום: ' || place_name,
      'תגובה: ' || new.comment,
      'דירוג: ' || new.rating || ' מתוך 5']);
  end if;
  return new;
exception when others then
  raise warning 'notify_new_report failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on all functions in schema private from public, anon, authenticated;

drop trigger if exists email_on_new_place on public.places;
create trigger email_on_new_place after insert on public.places
  for each row execute function private.notify_new_place();
drop trigger if exists email_on_new_report on public.place_reports;
create trigger email_on_new_report after insert on public.place_reports
  for each row execute function private.notify_new_report();

notify pgrst, 'reload schema';
