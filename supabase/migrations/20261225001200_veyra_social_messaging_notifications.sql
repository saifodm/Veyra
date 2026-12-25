-- Veyra social graph, notifications, direct-message permissions and RLS recursion fix.
create or replace function public.veyra_is_conversation_member(p_conversation_id uuid,p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public
as $$
 select exists(select 1 from public.conversation_members cm where cm.conversation_id=p_conversation_id and cm.user_id=p_user_id);
$$;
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

create or replace function public.list_veyra_following_people(p_query text default '')
returns table(id uuid,username text,display_name text,avatar_url text,is_private boolean,follow_status text)
language sql stable security definer set search_path=public
as $$
 select p.id,p.username,p.display_name,p.avatar_url,p.is_private,f.status
 from public.follows f join public.profiles p on p.id=f.followed_id
 where f.follower_id=auth.uid() and f.status='accepted' and p.account_status='active'
 and (coalesce(trim(p_query),'')='' or p.username ilike '%'||trim(p_query)||'%' or coalesce(p.display_name,'') ilike '%'||trim(p_query)||'%')
 order by coalesce(p.display_name,p.username) limit 40;
$$;
revoke all on function public.list_veyra_following_people(text) from public;
grant execute on function public.list_veyra_following_people(text) to authenticated;

create or replace function public.start_veyra_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_conversation uuid; target_private boolean; allowed boolean;
begin
 if auth.uid() is null or p_other_user_id=auth.uid() then raise exception 'Choose another account'; end if;
 select is_private into target_private from public.profiles where id=p_other_user_id and account_status='active';
 if not found then raise exception 'Account unavailable'; end if;
 select exists(select 1 from public.follows where follower_id=auth.uid() and followed_id=p_other_user_id and status='accepted')
 and exists(select 1 from public.follows where follower_id=p_other_user_id and followed_id=auth.uid() and status='accepted')
 into allowed;
 if target_private and not allowed then raise exception 'You can message this private account after they follow you back.'; end if;
 if not target_private and not exists(select 1 from public.follows where follower_id=auth.uid() and followed_id=p_other_user_id and status='accepted') then
   raise exception 'Follow this public account before messaging.';
 end if;
 select c.id into new_conversation from public.conversations c
 where public.veyra_is_conversation_member(c.id,auth.uid())
 and public.veyra_is_conversation_member(c.id,p_other_user_id)
 and (select count(*) from public.conversation_members cm where cm.conversation_id=c.id)=2
 limit 1;
 if new_conversation is not null then return new_conversation; end if;
 insert into public.conversations default values returning id into new_conversation;
 insert into public.conversation_members(conversation_id,user_id) values(new_conversation,auth.uid()),(new_conversation,p_other_user_id);
 return new_conversation;
end;
$$;
revoke all on function public.start_veyra_conversation(uuid) from public;
grant execute on function public.start_veyra_conversation(uuid) to authenticated;

create or replace function public.list_veyra_notifications()
returns table(id uuid,user_id uuid,actor_id uuid,type text,entity_id uuid,message text,is_read boolean,created_at timestamptz,actor_username text,actor_display_name text,actor_avatar_url text,actor_is_private boolean,viewer_follows_actor boolean)
language sql stable security definer set search_path=public
as $$
 select n.id,n.user_id,n.actor_id,n.type,n.entity_id,n.message,n.is_read,n.created_at,
 p.username,p.display_name,p.avatar_url,p.is_private,
 exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id and f.status='accepted')
 from public.veyra_notifications n left join public.profiles p on p.id=n.actor_id
 where n.user_id=auth.uid() order by n.created_at desc limit 100;
$$;
revoke all on function public.list_veyra_notifications() from public;
grant execute on function public.list_veyra_notifications() to authenticated;

create or replace function public.notify_veyra_follow()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 if new.status='accepted' and (tg_op='INSERT' or old.status is distinct from new.status) then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(new.followed_id,new.follower_id,'follow',new.follower_id,'started following you');
 end if;
 return new;
end;
$$;
drop trigger if exists veyra_follow_notification on public.follows;
create trigger veyra_follow_notification after insert or update of status on public.follows for each row execute function public.notify_veyra_follow();

create or replace function public.list_veyra_messageable_people(p_query text default '')
returns table(id uuid,username text,display_name text,avatar_url text,is_private boolean)
language sql stable security definer set search_path=public
as $$
 select p.id,p.username,p.display_name,p.avatar_url,p.is_private
 from public.follows f join public.profiles p on p.id=f.followed_id
 where f.follower_id=auth.uid() and f.status='accepted' and p.account_status='active'
 and (not p.is_private or exists(select 1 from public.follows back where back.follower_id=p.id and back.followed_id=auth.uid() and back.status='accepted'))
 and (coalesce(trim(p_query),'')='' or p.username ilike '%'||trim(p_query)||'%' or coalesce(p.display_name,'') ilike '%'||trim(p_query)||'%')
 order by coalesce(p.display_name,p.username) limit 40;
$$;
revoke all on function public.list_veyra_messageable_people(text) from public;
grant execute on function public.list_veyra_messageable_people(text) to authenticated;

drop function if exists public.list_veyra_notifications();
create function public.list_veyra_notifications()
returns table(id uuid,user_id uuid,actor_id uuid,type text,entity_id uuid,message text,is_read boolean,created_at timestamptz,actor_username text,actor_display_name text,actor_avatar_url text,actor_is_private boolean,viewer_follows_actor boolean,follow_status text)
language sql stable security definer set search_path=public
as $$
 select n.id,n.user_id,n.actor_id,n.type,n.entity_id,n.message,n.is_read,n.created_at,
 p.username,p.display_name,p.avatar_url,p.is_private,
 exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id and f.status='accepted'),
 (select f.status from public.follows f where f.follower_id=p.id and f.followed_id=auth.uid())
 from public.veyra_notifications n left join public.profiles p on p.id=n.actor_id
 where n.user_id=auth.uid() order by n.created_at desc limit 100;
$$;
grant execute on function public.list_veyra_notifications() to authenticated;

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
