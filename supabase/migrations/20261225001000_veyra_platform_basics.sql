-- Veyra platform basics: reports, moderation, notifications, discovery, verification, messaging and settings.
alter table public.profiles
  add column if not exists is_verified boolean not null default false,
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active','restricted','suspended'));

alter table public.posts
  add column if not exists is_removed boolean not null default false;
alter table public.comments
  add column if not exists is_removed boolean not null default false;
alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists read_at timestamptz;

create table if not exists public.veyra_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('like','comment','follow','mention','report','staff')),
  entity_id uuid,
  message text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists veyra_notifications_user_created_idx on public.veyra_notifications(user_id,created_at desc);
alter table public.veyra_notifications enable row level security;
drop policy if exists "Users read own notifications" on public.veyra_notifications;
create policy "Users read own notifications" on public.veyra_notifications for select to authenticated using(user_id=auth.uid());
drop policy if exists "Users update own notifications" on public.veyra_notifications;
create policy "Users update own notifications" on public.veyra_notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table if not exists public.veyra_hashtags (
  id uuid primary key default gen_random_uuid(),
  tag text not null unique,
  usage_count bigint not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.veyra_post_hashtags (
  post_id uuid not null references public.posts(id) on delete cascade,
  hashtag_id uuid not null references public.veyra_hashtags(id) on delete cascade,
  primary key(post_id,hashtag_id)
);
alter table public.veyra_hashtags enable row level security;
alter table public.veyra_post_hashtags enable row level security;
drop policy if exists "Hashtags readable by signed in users" on public.veyra_hashtags;
create policy "Hashtags readable by signed in users" on public.veyra_hashtags for select to authenticated using(true);
drop policy if exists "Post hashtags readable" on public.veyra_post_hashtags;
create policy "Post hashtags readable" on public.veyra_post_hashtags for select to authenticated using(exists(select 1 from public.posts p where p.id=post_id and p.is_removed=false));

create table if not exists public.veyra_platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.veyra_platform_settings enable row level security;
drop policy if exists "Staff read platform settings" on public.veyra_platform_settings;
create policy "Staff read platform settings" on public.veyra_platform_settings for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')));

create table if not exists public.veyra_message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction text not null check(char_length(reaction) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key(message_id,user_id,reaction)
);
alter table public.veyra_message_reactions enable row level security;
drop policy if exists "Conversation members read message reactions" on public.veyra_message_reactions;
create policy "Conversation members read message reactions" on public.veyra_message_reactions for select to authenticated using(
 exists(select 1 from public.messages m join public.conversation_members cm on cm.conversation_id=m.conversation_id where m.id=message_id and cm.user_id=auth.uid())
);
drop policy if exists "Conversation members add own reactions" on public.veyra_message_reactions;
create policy "Conversation members add own reactions" on public.veyra_message_reactions for insert to authenticated with check(
 user_id=auth.uid() and exists(select 1 from public.messages m join public.conversation_members cm on cm.conversation_id=m.conversation_id where m.id=message_id and cm.user_id=auth.uid())
);
drop policy if exists "Users remove own reactions" on public.veyra_message_reactions;
create policy "Users remove own reactions" on public.veyra_message_reactions for delete to authenticated using(user_id=auth.uid());

create or replace function public.refresh_veyra_post_hashtags()
returns trigger language plpgsql security definer set search_path=public
as $$
declare found_tag text; hashtag_id uuid;
begin
 delete from public.veyra_post_hashtags where post_id=new.id;
 if new.is_removed then return new; end if;
 for found_tag in select distinct lower(m[1]) from regexp_matches(coalesce(new.caption,''),'#([A-Za-z0-9_]{2,40})','g') as m loop
   insert into public.veyra_hashtags(tag,usage_count,updated_at) values(found_tag,0,now())
   on conflict(tag) do update set updated_at=now()
   returning id into hashtag_id;
   insert into public.veyra_post_hashtags(post_id,hashtag_id) values(new.id,hashtag_id) on conflict do nothing;
 end loop;
 update public.veyra_hashtags h set usage_count=(select count(*) from public.veyra_post_hashtags ph where ph.hashtag_id=h.id),updated_at=now();
 return new;
end;
$$;
drop trigger if exists veyra_post_hashtags_trigger on public.posts;
create trigger veyra_post_hashtags_trigger after insert or update of caption,is_removed on public.posts
for each row execute function public.refresh_veyra_post_hashtags();

create or replace function public.search_veyra(p_query text)
returns table(result_type text,id uuid,title text,subtitle text,avatar_url text,created_at timestamptz)
language plpgsql stable security definer set search_path=public
as $$
declare term text:=trim(coalesce(p_query,''));
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if char_length(term)<2 then return; end if;
 return query
  select 'user'::text,p.id,coalesce(nullif(p.display_name,''),p.username),('@'||p.username),p.avatar_url,p.created_at
  from public.profiles p where p.account_status='active' and (not p.is_private or p.id=auth.uid() or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id and f.status='accepted')) and (p.username ilike '%'||term||'%' or p.display_name ilike '%'||term||'%')
  order by p.username limit 20;
 return query
  select 'post'::text,po.id,left(po.caption,100),p.username,p.avatar_url,po.created_at
  from public.posts po join public.profiles p on p.id=po.author_id
  where po.is_removed=false and po.visibility='public' and p.account_status='active' and po.caption ilike '%'||term||'%'
  order by po.created_at desc limit 20;
 return query
  select 'hashtag'::text,h.id,'#'||h.tag,h.usage_count::text,null::text,h.updated_at
  from public.veyra_hashtags h where h.tag ilike '%'||replace(term,'#','')||'%' order by h.usage_count desc limit 10;
end;
$$;

create or replace function public.get_veyra_explore()
returns table(post_id uuid,caption text,created_at timestamptz,author_id uuid,username text,display_name text,avatar_url text,media_path text,media_type text)
language plpgsql stable security definer set search_path=public
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 return query
 select p.id,p.caption,p.created_at,p.author_id,pr.username,pr.display_name,pr.avatar_url,pm.storage_path,pm.media_type
 from public.posts p join public.profiles pr on pr.id=p.author_id
 left join lateral(select storage_path,media_type from public.post_media where post_id=p.id order by position limit 1) pm on true
 where p.visibility='public' and p.is_removed=false and pr.is_private=false and pr.account_status='active'
 order by p.created_at desc limit 60;
end;
$$;

create or replace function public.get_veyra_trending_hashtags()
returns table(tag text,usage_count bigint)
language sql stable security definer set search_path=public
as $$
 select tag,usage_count from public.veyra_hashtags where usage_count>0 order by usage_count desc,updated_at desc limit 20;
$$;

create or replace function public.set_veyra_verified(p_user_id uuid,p_verified boolean)
returns void language plpgsql security definer set search_path=public
as $$
declare actor_role text;
begin
 select role into actor_role from public.profiles where id=auth.uid();
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'Owner or Admin access required'; end if;
 update public.profiles set is_verified=p_verified,updated_at=now() where id=p_user_id and role<>'owner';
 if not found then raise exception 'Account not found or protected'; end if;
 insert into public.veyra_staff_audit(actor_id,action,target_user_id,metadata)
 values(auth.uid(),'verification_changed',p_user_id,jsonb_build_object('verified',p_verified));
end;
$$;

create or replace function public.set_veyra_account_status(p_user_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public
as $$
declare actor_role text; target_role text;
begin
 select role into actor_role from public.profiles where id=auth.uid();
 select role into target_role from public.profiles where id=p_user_id for update;
 if coalesce(actor_role,'') not in ('owner','admin','moderator') then raise exception 'Staff access required'; end if;
 if target_role is null or target_role='owner' then raise exception 'Account not found or protected'; end if;
 if actor_role='moderator' and p_status not in ('active','restricted') then raise exception 'Moderators cannot suspend accounts'; end if;
 if actor_role='admin' and target_role='admin' then raise exception 'Only Owner can manage Admin accounts'; end if;
 if p_status not in ('active','restricted','suspended') then raise exception 'Invalid account status'; end if;
 update public.profiles set account_status=p_status,updated_at=now() where id=p_user_id;
 insert into public.veyra_staff_audit(actor_id,action,target_user_id,metadata)
 values(auth.uid(),'account_status_changed',p_user_id,jsonb_build_object('status',p_status));
end;
$$;

create or replace function public.set_veyra_platform_setting(p_key text,p_value jsonb)
returns void language plpgsql security definer set search_path=public
as $$
declare actor_role text;
begin
 select role into actor_role from public.profiles where id=auth.uid();
 if actor_role not in ('owner','admin') then raise exception 'Owner or Admin access required'; end if;
 if p_key not in ('maintenance_mode','registration_enabled','max_upload_mb','announcement') then raise exception 'Unknown setting'; end if;
 if p_key='maintenance_mode' and actor_role<>'owner' then raise exception 'Only Owner can change maintenance mode'; end if;
 insert into public.veyra_platform_settings(key,value,updated_by,updated_at)
 values(p_key,p_value,auth.uid(),now())
 on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now();
 insert into public.veyra_staff_audit(actor_id,action,metadata)
 values(auth.uid(),'platform_setting_changed',jsonb_build_object('key',p_key,'value',p_value));
end;
$$;

create or replace function public.list_veyra_notifications()
returns setof public.veyra_notifications language sql stable security definer set search_path=public
as $$ select * from public.veyra_notifications where user_id=auth.uid() order by created_at desc limit 80; $$;

create or replace function public.mark_veyra_notification_read(p_notification_id uuid)
returns void language sql security definer set search_path=public
as $$ update public.veyra_notifications set is_read=true where id=p_notification_id and user_id=auth.uid(); $$;

create or replace function public.list_veyra_conversations()
returns table(conversation_id uuid,updated_at timestamptz,last_message text,last_sender uuid,unread_count bigint)
language sql stable security definer set search_path=public
as $$
 select c.id,coalesce(max(m.created_at),c.created_at),coalesce((array_agg(m.body order by m.created_at desc))[1],''),(array_agg(m.sender_id order by m.created_at desc))[1],
 (select count(*) from public.messages unread where unread.conversation_id=c.id and unread.sender_id<>auth.uid() and unread.read_at is null)
 from public.conversations c join public.conversation_members cm on cm.conversation_id=c.id
 left join public.messages m on m.conversation_id=c.id
 where cm.user_id=auth.uid() group by c.id,c.created_at order by coalesce(max(m.created_at),c.created_at) desc;
$$;

create or replace function public.mark_veyra_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
 if not exists(select 1 from public.conversation_members where conversation_id=p_conversation_id and user_id=auth.uid()) then raise exception 'Conversation access required'; end if;
 update public.messages set read_at=now() where conversation_id=p_conversation_id and sender_id<>auth.uid() and read_at is null;
end;
$$;

revoke all on function public.search_veyra(text) from public;
revoke all on function public.get_veyra_explore() from public;
revoke all on function public.get_veyra_trending_hashtags() from public;
revoke all on function public.set_veyra_verified(uuid,boolean) from public;
revoke all on function public.set_veyra_account_status(uuid,text) from public;
revoke all on function public.set_veyra_platform_setting(text,jsonb) from public;
revoke all on function public.list_veyra_notifications() from public;
revoke all on function public.mark_veyra_notification_read(uuid) from public;
revoke all on function public.list_veyra_conversations() from public;
revoke all on function public.mark_veyra_conversation_read(uuid) from public;
grant execute on function public.search_veyra(text) to authenticated;
grant execute on function public.get_veyra_explore() to authenticated;
grant execute on function public.get_veyra_trending_hashtags() to authenticated;
grant execute on function public.set_veyra_verified(uuid,boolean) to authenticated;
grant execute on function public.set_veyra_account_status(uuid,text) to authenticated;
grant execute on function public.set_veyra_platform_setting(text,jsonb) to authenticated;
grant execute on function public.list_veyra_notifications() to authenticated;
grant execute on function public.mark_veyra_notification_read(uuid) to authenticated;
grant execute on function public.list_veyra_conversations() to authenticated;
grant execute on function public.mark_veyra_conversation_read(uuid) to authenticated;

insert into public.veyra_platform_settings(key,value) values
 ('maintenance_mode','false'::jsonb),('registration_enabled','true'::jsonb),('max_upload_mb','20'::jsonb),('announcement','""'::jsonb)
on conflict(key) do nothing;


-- Safe conversation creation: the caller may start a direct conversation with one active account.
create or replace function public.start_veyra_conversation(p_other_user_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_conversation uuid;
begin
 if auth.uid() is null or p_other_user_id=auth.uid() then raise exception 'Choose another account'; end if;
 if not exists(select 1 from public.profiles where id=p_other_user_id and account_status='active') then raise exception 'Account unavailable'; end if;
 select c.id into new_conversation
 from public.conversations c
 join public.conversation_members a on a.conversation_id=c.id and a.user_id=auth.uid()
 join public.conversation_members b on b.conversation_id=c.id and b.user_id=p_other_user_id
 where (select count(*) from public.conversation_members cm where cm.conversation_id=c.id)=2
 limit 1;
 if new_conversation is not null then return new_conversation; end if;
 insert into public.conversations default values returning id into new_conversation;
 insert into public.conversation_members(conversation_id,user_id) values(new_conversation,auth.uid()),(new_conversation,p_other_user_id);
 return new_conversation;
end;
$$;
revoke all on function public.start_veyra_conversation(uuid) from public;
grant execute on function public.start_veyra_conversation(uuid) to authenticated;

-- Notifications are generated server-side from social activity.
create or replace function public.notify_veyra_like()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid;
begin
 select author_id into owner_id from public.posts where id=new.post_id;
 if owner_id is not null and owner_id<>new.user_id then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.user_id,'like',new.post_id,'liked your post');
 end if;
 return new;
end;
$$;
drop trigger if exists veyra_like_notification on public.likes;
create trigger veyra_like_notification after insert on public.likes for each row execute function public.notify_veyra_like();

create or replace function public.notify_veyra_comment()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid;
begin
 select author_id into owner_id from public.posts where id=new.post_id;
 if owner_id is not null and owner_id<>new.author_id then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.author_id,'comment',new.post_id,'commented on your post');
 end if;
 return new;
end;
$$;
drop trigger if exists veyra_comment_notification on public.comments;
create trigger veyra_comment_notification after insert on public.comments for each row execute function public.notify_veyra_comment();

create or replace function public.notify_veyra_follow()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 if new.status='accepted' then
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(new.followed_id,new.follower_id,'follow',new.follower_id,'started following you');
 end if;
 return new;
end;
$$;
drop trigger if exists veyra_follow_notification on public.follows;
create trigger veyra_follow_notification after insert or update of status on public.follows for each row execute function public.notify_veyra_follow();


drop function if exists public.get_veyra_staff_user(uuid);
create function public.get_veyra_staff_user(p_user_id uuid)
returns table(id uuid,username text,display_name text,role text,created_at timestamptz,avatar_url text,bio text,website text,location text,post_count bigint,follower_count bigint,following_count bigint,is_verified boolean,account_status text)
language plpgsql stable security definer set search_path=public
as $$
begin
 if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
 return query select p.id,p.username,p.display_name,p.role,p.created_at,p.avatar_url,p.bio,p.website,p.location,
  (select count(*) from public.posts x where x.author_id=p.id),
  (select count(*) from public.follows f where f.followed_id=p.id and f.status='accepted'),
  (select count(*) from public.follows f where f.follower_id=p.id and f.status='accepted'),
  p.is_verified,p.account_status
 from public.profiles p where p.id=p_user_id;
end;
$$;
revoke all on function public.get_veyra_staff_user(uuid) from public;
grant execute on function public.get_veyra_staff_user(uuid) to authenticated;


create or replace function public.notify_veyra_staff_report()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
 select id,new.reporter_id,'report',new.id,'A new report needs review'
 from public.profiles where role in ('owner','admin','moderator');
 return new;
end;
$$;
drop trigger if exists veyra_staff_report_notification on public.veyra_reports;
create trigger veyra_staff_report_notification after insert on public.veyra_reports
for each row execute function public.notify_veyra_staff_report();
