-- Ensure notifications are included in Supabase Realtime publication.
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='veyra_notifications') then
  alter publication supabase_realtime add table public.veyra_notifications;
 end if;
end $$;
