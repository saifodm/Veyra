-- Client-side announcement banners and live platform-control refreshes.
grant select on public.veyra_staff_announcements to authenticated;

update public.veyra_platform_settings
set description='Temporarily blocks post publishing, stories, direct messages and media uploads for non-staff. Browsing remains available.'
where setting_key='maintenance_mode';

do $veyra_publication$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='veyra_staff_announcements'
    ) then
      alter publication supabase_realtime add table public.veyra_staff_announcements;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='veyra_platform_settings'
    ) then
      alter publication supabase_realtime add table public.veyra_platform_settings;
    end if;
  end if;
end;
$veyra_publication$;
