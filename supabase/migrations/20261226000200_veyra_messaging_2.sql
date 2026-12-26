-- Veyra Messaging 2.0: replies, reactions, edits, attachments, groups,
-- per-user conversation controls, and optional disappearing messages.
create extension if not exists pgcrypto;

alter table public.conversations
  add column if not exists title text,
  add column if not exists avatar_url text,
  add column if not exists is_group boolean not null default false;

alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists reply_to uuid references public.messages(id) on delete set null,
  add column if not exists attachment_path text,
  add column if not exists attachment_type text,
  add column if not exists attachment_name text,
  add column if not exists expires_at timestamptz;

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique(message_id,user_id,emoji)
);
alter table public.message_reactions enable row level security;
drop policy if exists "Conversation members read message reactions" on public.message_reactions;
create policy "Conversation members read message reactions" on public.message_reactions for select using (
 exists(select 1 from public.messages m join public.conversation_members cm on cm.conversation_id=m.conversation_id where m.id=message_id and cm.user_id=auth.uid())
);
drop policy if exists "Members add own message reactions" on public.message_reactions;
create policy "Members add own message reactions" on public.message_reactions for insert with check (
 user_id=auth.uid() and exists(select 1 from public.messages m join public.conversation_members cm on cm.conversation_id=m.conversation_id where m.id=message_id and cm.user_id=auth.uid())
);
drop policy if exists "Members remove own message reactions" on public.message_reactions;
create policy "Members remove own message reactions" on public.message_reactions for delete using (user_id=auth.uid());

create table if not exists public.conversation_user_settings (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 is_muted boolean not null default false,
 is_pinned boolean not null default false,
 is_archived boolean not null default false,
 disappear_after_seconds integer check(disappear_after_seconds is null or disappear_after_seconds in (0,86400,604800,2592000)),
 updated_at timestamptz not null default now(),
 primary key(conversation_id,user_id)
);
alter table public.conversation_user_settings enable row level security;
drop policy if exists "Users read own conversation settings" on public.conversation_user_settings;
create policy "Users read own conversation settings" on public.conversation_user_settings for select using(user_id=auth.uid());
drop policy if exists "Users manage own conversation settings" on public.conversation_user_settings;
create policy "Users manage own conversation settings" on public.conversation_user_settings for all using (
 user_id=auth.uid() and exists(select 1 from public.conversation_members cm where cm.conversation_id=conversation_user_settings.conversation_id and cm.user_id=auth.uid())
) with check (
 user_id=auth.uid() and exists(select 1 from public.conversation_members cm where cm.conversation_id=conversation_id and cm.user_id=auth.uid())
);

drop policy if exists "Members edit own messages" on public.messages;
create policy "Members edit own messages" on public.messages for update using (
 sender_id=auth.uid() and exists(select 1 from public.conversation_members cm where cm.conversation_id=messages.conversation_id and cm.user_id=auth.uid())
) with check(sender_id=auth.uid());
drop policy if exists "Members delete own messages" on public.messages;
create policy "Members delete own messages" on public.messages for delete using (
 sender_id=auth.uid() and exists(select 1 from public.conversation_members cm where cm.conversation_id=messages.conversation_id and cm.user_id=auth.uid())
);

create or replace function public.create_veyra_group_conversation(p_title text,p_member_ids uuid[])
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_member uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if coalesce(array_length(p_member_ids,1),0)<2 then raise exception 'Choose at least two people for a group'; end if;
 insert into public.conversations(title,is_group) values(left(nullif(trim(p_title),''),60),true) returning id into v_id;
 insert into public.conversation_members(conversation_id,user_id) values(v_id,auth.uid());
 foreach v_member in array p_member_ids loop
   if v_member<>auth.uid() and exists(select 1 from public.profiles where id=v_member) then
     insert into public.conversation_members(conversation_id,user_id) values(v_id,v_member) on conflict do nothing;
   end if;
 end loop;
 if (select count(*) from public.conversation_members where conversation_id=v_id)<3 then
   raise exception 'Choose at least two other members';
 end if;
 return v_id;
end $$;
revoke all on function public.create_veyra_group_conversation(text,uuid[]) from public;
grant execute on function public.create_veyra_group_conversation(text,uuid[]) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('veyra-messages','veyra-messages',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','audio/webm','audio/ogg','audio/mpeg'])
on conflict(id) do update set public=false,file_size_limit=52428800;

drop policy if exists "Conversation members read message media" on storage.objects;
create policy "Conversation members read message media" on storage.objects for select to authenticated using (
 bucket_id='veyra-messages' and exists(
  select 1 from public.conversation_members cm
  where cm.user_id=auth.uid() and (storage.foldername(name))[1]=cm.conversation_id::text
 )
);
drop policy if exists "Conversation members upload message media" on storage.objects;
create policy "Conversation members upload message media" on storage.objects for insert to authenticated with check (
 bucket_id='veyra-messages' and exists(
  select 1 from public.conversation_members cm
  where cm.user_id=auth.uid() and (storage.foldername(name))[1]=cm.conversation_id::text
 )
);
drop policy if exists "Owners delete own message media" on storage.objects;
create policy "Owners delete own message media" on storage.objects for delete to authenticated using (
 bucket_id='veyra-messages' and owner_id=auth.uid()::text
);


create or replace function public.purge_veyra_expired_messages(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not exists(
   select 1 from public.conversation_members cm
   where cm.conversation_id=p_conversation_id and cm.user_id=auth.uid()
 ) then raise exception 'Not a conversation member'; end if;
 delete from public.messages
 where conversation_id=p_conversation_id and expires_at is not null and expires_at<=now();
end $$;
revoke all on function public.purge_veyra_expired_messages(uuid) from public;
grant execute on function public.purge_veyra_expired_messages(uuid) to authenticated;
