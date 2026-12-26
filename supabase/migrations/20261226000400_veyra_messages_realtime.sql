-- Ensure chat message inserts, edits, and deletes are broadcast to both
-- conversation members through Supabase Realtime.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'messages'
     ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end
$$;

-- Include old row values for reliable UPDATE/DELETE change events.
alter table public.messages replica identity full;
