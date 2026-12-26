-- Per-user message hiding for the "Delete for me" action.
create table if not exists public.message_hidden_for_user (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key(message_id,user_id)
);

alter table public.message_hidden_for_user enable row level security;

drop policy if exists "Users read their hidden messages" on public.message_hidden_for_user;
create policy "Users read their hidden messages"
on public.message_hidden_for_user for select to authenticated
using (user_id = auth.uid());

drop policy if exists "Users hide messages in their own inbox" on public.message_hidden_for_user;
create policy "Users hide messages in their own inbox"
on public.message_hidden_for_user for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.messages m
    join public.conversation_members cm on cm.conversation_id = m.conversation_id
    where m.id = message_id and cm.user_id = auth.uid()
  )
);

drop policy if exists "Users unhide messages in their own inbox" on public.message_hidden_for_user;
create policy "Users unhide messages in their own inbox"
on public.message_hidden_for_user for delete to authenticated
using (user_id = auth.uid());

grant select, insert, delete on public.message_hidden_for_user to authenticated;

-- Enable realtime notifications for per-user hides when the table is not
-- already included in the project's realtime publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'message_hidden_for_user'
     ) then
    alter publication supabase_realtime add table public.message_hidden_for_user;
  end if;
end $$;
