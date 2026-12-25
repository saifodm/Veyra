-- Ensure the conversation membership helper exists even if migration 012 was not applied.
create or replace function public.veyra_is_conversation_member(p_conversation_id uuid,p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.conversation_members cm where cm.conversation_id=p_conversation_id and cm.user_id=p_user_id); $$;
revoke all on function public.veyra_is_conversation_member(uuid,uuid) from public;
grant execute on function public.veyra_is_conversation_member(uuid,uuid) to authenticated;
drop policy if exists "Members read membership" on public.conversation_members;
create policy "Members read membership" on public.conversation_members for select to authenticated using(user_id=auth.uid());
drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations for select to authenticated using(public.veyra_is_conversation_member(id));
drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages for select to authenticated using(public.veyra_is_conversation_member(conversation_id));
drop policy if exists "Members send messages as themselves" on public.messages;
create policy "Members send messages as themselves" on public.messages for insert to authenticated with check(sender_id=auth.uid() and public.veyra_is_conversation_member(conversation_id));

-- Veyra messaging requests, notification actor fallback, and corrected RPC signatures.
drop function if exists public.list_veyra_notifications();
create function public.list_veyra_notifications()
returns table(id uuid,user_id uuid,actor_id uuid,type text,entity_id uuid,message text,is_read boolean,created_at timestamptz,actor_username text,actor_display_name text,actor_avatar_url text,actor_is_private boolean,viewer_follows_actor boolean,follow_status text)
language sql stable security definer set search_path=public
as $$
 select n.id,n.user_id,coalesce(n.actor_id,n.entity_id),n.type,n.entity_id,n.message,n.is_read,n.created_at,
 p.username,p.display_name,p.avatar_url,p.is_private,
 exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id and f.status='accepted'),
 (select f.status from public.follows f where f.follower_id=p.id and f.followed_id=auth.uid())
 from public.veyra_notifications n
 left join public.profiles p on p.id=coalesce(n.actor_id,n.entity_id)
 where n.user_id=auth.uid() order by n.created_at desc limit 100;
$$;
revoke all on function public.list_veyra_notifications() from public;
grant execute on function public.list_veyra_notifications() to authenticated;

create or replace function public.start_veyra_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_conversation uuid; target_private boolean; viewer_follows boolean; target_follows boolean;
begin
 if auth.uid() is null or p_other_user_id=auth.uid() then raise exception 'Choose another account'; end if;
 select is_private into target_private from public.profiles where id=p_other_user_id and account_status='active';
 if not found then raise exception 'Account unavailable'; end if;
 select exists(select 1 from public.follows where follower_id=auth.uid() and followed_id=p_other_user_id and status='accepted') into viewer_follows;
 select exists(select 1 from public.follows where follower_id=p_other_user_id and followed_id=auth.uid() and status='accepted') into target_follows;
 if not viewer_follows then raise exception 'Follow this account before opening a conversation.'; end if;
 if target_private and not target_follows then raise exception 'This private account must follow you back before direct messaging is available. You can send a message request instead.'; end if;
 select c.id into new_conversation from public.conversations c
 where public.veyra_is_conversation_member(c.id,auth.uid()) and public.veyra_is_conversation_member(c.id,p_other_user_id)
 and (select count(*) from public.conversation_members cm where cm.conversation_id=c.id)=2 limit 1;
 if new_conversation is not null then return new_conversation; end if;
 insert into public.conversations default values returning id into new_conversation;
 insert into public.conversation_members(conversation_id,user_id) values(new_conversation,auth.uid()),(new_conversation,p_other_user_id);
 return new_conversation;
end;
$$;
revoke all on function public.start_veyra_conversation(uuid) from public;
grant execute on function public.start_veyra_conversation(uuid) to authenticated;

create table if not exists public.veyra_message_requests(
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 4000),
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 created_at timestamptz not null default now(),
 responded_at timestamptz,
 check(sender_id<>recipient_id)
);
create index if not exists veyra_message_requests_recipient_idx on public.veyra_message_requests(recipient_id,status,created_at desc);
alter table public.veyra_message_requests enable row level security;
drop policy if exists "Participants read message requests" on public.veyra_message_requests;
create policy "Participants read message requests" on public.veyra_message_requests for select to authenticated using(sender_id=auth.uid() or recipient_id=auth.uid());

create or replace function public.send_veyra_message_request(p_recipient_id uuid,p_body text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare request_id uuid; mutual boolean; conversation_id uuid;
begin
 if auth.uid() is null or p_recipient_id=auth.uid() then raise exception 'Choose another account'; end if;
 if nullif(trim(p_body),'') is null or char_length(trim(p_body))>4000 then raise exception 'Message must be between 1 and 4000 characters'; end if;
 if not exists(select 1 from public.profiles where id=p_recipient_id and account_status='active') then raise exception 'Account unavailable'; end if;
 select exists(select 1 from public.follows a join public.follows b on b.follower_id=a.followed_id and b.followed_id=a.follower_id where a.follower_id=auth.uid() and a.followed_id=p_recipient_id and a.status='accepted' and b.status='accepted') into mutual;
 if mutual then
   select c.id into conversation_id from public.conversations c
   where public.veyra_is_conversation_member(c.id,auth.uid()) and public.veyra_is_conversation_member(c.id,p_recipient_id)
   and (select count(*) from public.conversation_members cm where cm.conversation_id=c.id)=2 limit 1;
   if conversation_id is null then
     insert into public.conversations default values returning id into conversation_id;
     insert into public.conversation_members(conversation_id,user_id) values(conversation_id,auth.uid()),(conversation_id,p_recipient_id);
   end if;
   insert into public.messages(conversation_id,sender_id,body) values(conversation_id,auth.uid(),trim(p_body));
   return jsonb_build_object('kind','conversation','conversation_id',conversation_id);
 end if;
 if exists(select 1 from public.veyra_message_requests where sender_id=auth.uid() and recipient_id=p_recipient_id and status='pending') then
   raise exception 'You already have a pending message request for this person';
 end if;
 insert into public.veyra_message_requests(sender_id,recipient_id,body) values(auth.uid(),p_recipient_id,trim(p_body)) returning id into request_id;
 return jsonb_build_object('kind','request','request_id',request_id);
end;
$$;
revoke all on function public.send_veyra_message_request(uuid,text) from public;
grant execute on function public.send_veyra_message_request(uuid,text) to authenticated;

create or replace function public.list_veyra_message_requests()
returns table(id uuid,sender_id uuid,body text,created_at timestamptz,username text,display_name text,avatar_url text)
language sql stable security definer set search_path=public
as $$
 select r.id,r.sender_id,r.body,r.created_at,p.username,p.display_name,p.avatar_url
 from public.veyra_message_requests r join public.profiles p on p.id=r.sender_id
 where r.recipient_id=auth.uid() and r.status='pending'
 order by r.created_at desc limit 100;
$$;
revoke all on function public.list_veyra_message_requests() from public;
grant execute on function public.list_veyra_message_requests() to authenticated;

create or replace function public.respond_veyra_message_request(p_request_id uuid,p_accept boolean)
returns uuid language plpgsql security definer set search_path=public
as $$
declare r public.veyra_message_requests%rowtype; conversation_id uuid;
begin
 select * into r from public.veyra_message_requests where id=p_request_id and recipient_id=auth.uid() and status='pending' for update;
 if not found then raise exception 'Message request no longer exists'; end if;
 if not p_accept then
   update public.veyra_message_requests set status='declined',responded_at=now() where id=p_request_id;
   delete from public.veyra_message_requests where id=p_request_id;
   return null;
 end if;
 select c.id into conversation_id from public.conversations c
 where public.veyra_is_conversation_member(c.id,auth.uid()) and public.veyra_is_conversation_member(c.id,r.sender_id)
 and (select count(*) from public.conversation_members cm where cm.conversation_id=c.id)=2 limit 1;
 if conversation_id is null then
   insert into public.conversations default values returning id into conversation_id;
   insert into public.conversation_members(conversation_id,user_id) values(conversation_id,auth.uid()),(conversation_id,r.sender_id);
 end if;
 insert into public.messages(conversation_id,sender_id,body) values(conversation_id,r.sender_id,r.body);
 update public.veyra_message_requests set status='accepted',responded_at=now() where id=p_request_id;
 return conversation_id;
end;
$$;
revoke all on function public.respond_veyra_message_request(uuid,boolean) from public;
grant execute on function public.respond_veyra_message_request(uuid,boolean) to authenticated;

create or replace function public.list_veyra_messageable_people(p_query text default '')
returns table(id uuid,username text,display_name text,avatar_url text,is_private boolean)
language sql stable security definer set search_path=public
as $$
 select p.id,p.username,p.display_name,p.avatar_url,p.is_private
 from public.profiles p
 where p.id<>auth.uid() and p.account_status='active'
 and (coalesce(trim(p_query),'')='' or p.username ilike '%'||trim(p_query)||'%' or coalesce(p.display_name,'') ilike '%'||trim(p_query)||'%')
 order by coalesce(p.display_name,p.username) limit 30;
$$;
revoke all on function public.list_veyra_messageable_people(text) from public;
grant execute on function public.list_veyra_messageable_people(text) to authenticated;

create or replace function public.notify_veyra_follow()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 if tg_op='INSERT' then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(new.followed_id,new.follower_id,'follow',new.follower_id,
   case when new.status='pending' then 'requested to follow you' else 'started following you' end);
 elsif old.status is distinct from new.status and new.status='accepted' then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(new.followed_id,new.follower_id,'follow',new.follower_id,'started following you');
 end if;
 return new;
end;
$$;
drop trigger if exists veyra_follow_notification on public.follows;
create trigger veyra_follow_notification after insert or update of status on public.follows for each row execute function public.notify_veyra_follow();
