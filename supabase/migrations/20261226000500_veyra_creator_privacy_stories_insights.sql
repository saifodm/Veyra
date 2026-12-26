-- Veyra 2.2: creator insights, Reels discovery, Close Friends, story interactions,
-- verification requests, and account blocking.
create extension if not exists pgcrypto;

create table if not exists public.close_friends (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(owner_id,friend_id),
  check(owner_id <> friend_id)
);
alter table public.close_friends enable row level security;
drop policy if exists "Users manage their close friends" on public.close_friends;
create policy "Users manage their close friends" on public.close_friends
for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
drop policy if exists "Users read close friend membership" on public.close_friends;

create table if not exists public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker_id,blocked_id),
  check(blocker_id <> blocked_id)
);
alter table public.blocked_users enable row level security;
drop policy if exists "Users manage their blocked accounts" on public.blocked_users;
create policy "Users manage their blocked accounts" on public.blocked_users
for all to authenticated using(blocker_id=auth.uid()) with check(blocker_id=auth.uid());

alter table public.stories add column if not exists audience text not null default 'followers' check(audience in ('followers','close_friends'));

create or replace function public.veyra_is_close_friend(p_owner uuid,p_friend uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.close_friends cf where cf.owner_id=p_owner and cf.friend_id=p_friend);
$$;
revoke all on function public.veyra_is_close_friend(uuid,uuid) from public;
grant execute on function public.veyra_is_close_friend(uuid,uuid) to authenticated;

create or replace function public.veyra_is_blocked(p_first uuid,p_second uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.blocked_users b where
  (b.blocker_id=p_first and b.blocked_id=p_second)
  or (b.blocker_id=p_second and b.blocked_id=p_first));
$$;
revoke all on function public.veyra_is_blocked(uuid,uuid) from public;
grant execute on function public.veyra_is_blocked(uuid,uuid) to authenticated;

create or replace function public.veyra_can_view_story(p_story_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(
  select 1 from public.stories s join public.profiles p on p.id=s.author_id
  where s.id=p_story_id and s.expires_at>now() and (
   s.author_id=auth.uid() or (
    p.account_status='active'
    and not public.veyra_is_blocked(auth.uid(),s.author_id)
    and (not p.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=s.author_id and f.status='accepted'))
    and (s.audience='followers' or public.veyra_is_close_friend(s.author_id,auth.uid()))
   )
  )
 );
$$;
revoke all on function public.veyra_can_view_story(uuid) from public;
grant execute on function public.veyra_can_view_story(uuid) to authenticated;

-- Security-definer Explore must enforce blocks itself because it bypasses table RLS.
create or replace function public.get_veyra_explore()
returns table(post_id uuid,caption text,created_at timestamptz,author_id uuid,username text,display_name text,avatar_url text,media_path text,media_type text)
language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 return query
 select p.id,p.caption,p.created_at,p.author_id,pr.username,pr.display_name,pr.avatar_url,pm.storage_path,pm.media_type
 from public.posts p join public.profiles pr on pr.id=p.author_id
 left join lateral(select pm_src.storage_path,pm_src.media_type from public.post_media pm_src where pm_src.post_id=p.id order by pm_src.position limit 1) pm on true
 where p.visibility='public' and p.is_removed=false and pr.is_private=false and pr.account_status='active'
   and not public.veyra_is_blocked(auth.uid(),p.author_id)
 order by p.created_at desc limit 60;
end;
$$;
revoke all on function public.get_veyra_explore() from public;
grant execute on function public.get_veyra_explore() to authenticated;

create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key(story_id,viewer_id)
);
alter table public.story_views enable row level security;
drop policy if exists "Story owners read story views" on public.story_views;
create policy "Story owners read story views" on public.story_views for select to authenticated
using(exists(select 1 from public.stories s where s.id=story_id and s.author_id=auth.uid()));
drop policy if exists "Users record their own story views" on public.story_views;
create policy "Users record their own story views" on public.story_views for insert to authenticated
with check(viewer_id=auth.uid() and public.veyra_can_view_story(story_id));

create table if not exists public.story_reactions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check(char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique(story_id,user_id)
);
alter table public.story_reactions enable row level security;
drop policy if exists "Story participants read reactions" on public.story_reactions;
create policy "Story participants read reactions" on public.story_reactions for select to authenticated
using(user_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.author_id=auth.uid()));
drop policy if exists "Users react to visible stories" on public.story_reactions;
create policy "Users react to visible stories" on public.story_reactions for insert to authenticated
with check(user_id=auth.uid() and public.veyra_can_view_story(story_id));
drop policy if exists "Users remove own story reactions" on public.story_reactions;
create policy "Users remove own story reactions" on public.story_reactions for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Story owners read story views" on public.story_views;
create policy "Story owners read story views" on public.story_views for select to authenticated
using(exists(select 1 from public.stories s where s.id=story_id and s.author_id=auth.uid()));
drop policy if exists "Users record their own story views" on public.story_views;
create policy "Users record their own story views" on public.story_views for insert to authenticated
with check(viewer_id=auth.uid() and public.veyra_can_view_story(story_id));

drop policy if exists "Users react to visible stories" on public.story_reactions;
create policy "Users react to visible stories" on public.story_reactions for insert to authenticated
with check(user_id=auth.uid() and exists(select 1 from public.stories s where s.id=story_id and s.expires_at>now()
 and (s.author_id=auth.uid() or (exists(select 1 from public.profiles sp where sp.id=s.author_id and (not sp.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=s.author_id and f.status='accepted')))
 and (s.audience='followers' or public.veyra_is_close_friend(s.author_id,auth.uid()))))
 and not public.veyra_is_blocked(auth.uid(),s.author_id)));
drop policy if exists "Users update their story reactions" on public.story_reactions;
create policy "Users update their story reactions" on public.story_reactions for update to authenticated
using(user_id=auth.uid() and public.veyra_can_view_story(story_id)) with check(user_id=auth.uid() and public.veyra_can_view_story(story_id));

create or replace function public.react_veyra_story(p_story_id uuid,p_emoji text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if char_length(coalesce(p_emoji,''))<1 or char_length(p_emoji)>16 then raise exception 'Choose a valid reaction'; end if;
 if not public.veyra_can_view_story(p_story_id) then raise exception 'You cannot react to this story'; end if;
 insert into public.story_reactions(story_id,user_id,emoji)
 values(p_story_id,auth.uid(),p_emoji)
 on conflict(story_id,user_id) do update set emoji=excluded.emoji,created_at=now();
end;
$$;
revoke all on function public.react_veyra_story(uuid,text) from public;
grant execute on function public.react_veyra_story(uuid,text) to authenticated;

drop policy if exists "View story media for allowed audience" on storage.objects;
create policy "View story media for allowed audience" on storage.objects for select to authenticated
using(bucket_id='veyra-stories' and exists(select 1 from public.stories s where s.media_path=name and public.veyra_can_view_story(s.id)));

create or replace function public.review_veyra_verification(p_request_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=public as $$
declare target_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and role in ('owner','admin')) then
  raise exception 'Owner or Admin access required';
 end if;
 select user_id into target_id from public.verification_requests where id=p_request_id and status='pending' for update;
 if not found then raise exception 'Pending verification request not found'; end if;
 update public.verification_requests set status=case when p_approve then 'approved' else 'rejected' end,reviewed_at=now() where id=p_request_id;
 if p_approve then update public.profiles set is_verified=true,updated_at=now() where id=target_id; end if;
end $$;
revoke all on function public.review_veyra_verification(uuid,boolean) from public;
grant execute on function public.review_veyra_verification(uuid,boolean) to authenticated;

create table if not exists public.story_replies (
 id uuid primary key default gen_random_uuid(),
 story_id uuid not null references public.stories(id) on delete cascade,
 sender_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(trim(body)) between 1 and 1000),
 created_at timestamptz not null default now()
);
alter table public.story_replies enable row level security;
drop policy if exists "Story owners and reply authors read story replies" on public.story_replies;
create policy "Story owners and reply authors read story replies" on public.story_replies for select to authenticated
using(sender_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.author_id=auth.uid()));
drop policy if exists "Members reply to visible stories" on public.story_replies;
create policy "Members reply to visible stories" on public.story_replies for insert to authenticated
with check(sender_id=auth.uid() and public.veyra_can_view_story(story_id));
drop policy if exists "Users delete their own story replies" on public.story_replies;
create policy "Users delete their own story replies" on public.story_replies for delete to authenticated using(sender_id=auth.uid());

create table if not exists public.post_views (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  view_day date not null default current_date,
  created_at timestamptz not null default now(),
  unique(post_id,viewer_id,view_day)
);
alter table public.post_views enable row level security;
drop policy if exists "Creators read post views" on public.post_views;
create policy "Creators read post views" on public.post_views for select to authenticated
using(exists(select 1 from public.posts p where p.id=post_id and p.author_id=auth.uid()));

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null check(char_length(trim(full_name)) between 2 and 100),
  category text not null check(category in ('creator','business','public_figure','other')),
  profile_url text,
  explanation text not null check(char_length(trim(explanation)) between 20 and 1200),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.verification_requests enable row level security;
drop policy if exists "Staff review verification requests" on public.verification_requests;
create policy "Staff review verification requests" on public.verification_requests
for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin')));
drop policy if exists "Staff update verification requests" on public.verification_requests;
create policy "Staff update verification requests" on public.verification_requests
for update to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin')))
with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin')));
drop policy if exists "Users submit verification requests" on public.verification_requests;
create policy "Users submit verification requests" on public.verification_requests for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "Users read own verification requests" on public.verification_requests;
create policy "Users read own verification requests" on public.verification_requests for select to authenticated using(user_id=auth.uid());

alter table public.stories add column if not exists audience text not null default 'followers'
  check(audience in ('followers','close_friends'));
create index if not exists close_friends_owner_idx on public.close_friends(owner_id);
create index if not exists blocked_users_reverse_idx on public.blocked_users(blocked_id);
create index if not exists post_views_post_day_idx on public.post_views(post_id,view_day);
create index if not exists stories_author_expiry_idx on public.stories(author_id,expires_at desc);

-- Replace broad profile/post/story policies so a block works in both directions.
drop policy if exists "Active profiles are discoverable" on public.profiles;
create policy "Active profiles are discoverable" on public.profiles for select to authenticated
using (
  id=auth.uid()
  or exists(select 1 from public.blocked_users b where b.blocker_id=auth.uid() and b.blocked_id=profiles.id)
  or not public.veyra_is_blocked(auth.uid(),profiles.id)
);
drop policy if exists "Posts respect account and post visibility" on public.posts;
create policy "Posts respect account and post visibility" on public.posts for select to authenticated using (
  (author_id=auth.uid() or (
    not public.veyra_is_blocked(auth.uid(),posts.author_id)
    and (
      (visibility='public' and exists(select 1 from public.profiles p where p.id=posts.author_id and
        (not p.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=posts.author_id and f.status='accepted'))))
      or (visibility='followers' and exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=posts.author_id and f.status='accepted'))
    )
  ))
);
drop policy if exists "Active stories respect account privacy" on public.stories;
create policy "Active stories respect account privacy" on public.stories for select to authenticated using (
 expires_at>now() and (
  author_id=auth.uid()
  or (
   not public.veyra_is_blocked(auth.uid(),stories.author_id)
   and exists(select 1 from public.profiles p where p.id=stories.author_id and
    (not p.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=stories.author_id and f.status='accepted')))
   and (audience='followers' or public.veyra_is_close_friend(stories.author_id,auth.uid()))
  )
 )
);

create or replace function public.search_veyra_people(p_query text)
returns table(id uuid,username text,display_name text,avatar_url text,is_private boolean)
language sql stable security definer set search_path=public as $$
 select p.id,p.username,p.display_name,p.avatar_url,p.is_private
 from public.profiles p
 where p.id<>auth.uid() and char_length(trim(coalesce(p_query,'')))>=2
 and (p.username ilike '%'||trim(p_query)||'%' or coalesce(p.display_name,'') ilike '%'||trim(p_query)||'%')
 and not exists(select 1 from public.blocked_users b where
  (b.blocker_id=auth.uid() and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=auth.uid()))
 order by coalesce(p.display_name,p.username) limit 30;
$$;
revoke all on function public.search_veyra_people(text) from public;
grant execute on function public.search_veyra_people(text) to authenticated;

-- Prevent a blocked account from continuing to send messages in an existing conversation.
create or replace function public.prevent_blocked_veyra_message()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if exists(
  select 1 from public.conversation_members cm
  join public.blocked_users b on
   (b.blocker_id=auth.uid() and b.blocked_id=cm.user_id)
   or (b.blocker_id=cm.user_id and b.blocked_id=auth.uid())
  where cm.conversation_id=new.conversation_id and cm.user_id<>auth.uid()
 ) then raise exception 'Messaging is unavailable because one account has blocked the other'; end if;
 return new;
end $$;
drop trigger if exists prevent_blocked_veyra_message_trigger on public.messages;
create trigger prevent_blocked_veyra_message_trigger before insert on public.messages
for each row execute function public.prevent_blocked_veyra_message();

create or replace function public.record_veyra_post_view(p_post_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if exists(
  select 1
  from public.posts p
  join public.profiles pr on pr.id=p.author_id
  where p.id=p_post_id
    and p.author_id<>auth.uid()
    and p.visibility='public'
    and p.is_removed=false
    and pr.is_private=false
    and pr.account_status='active'
    and not public.veyra_is_blocked(auth.uid(),p.author_id)
 ) then
  insert into public.post_views(post_id,viewer_id,view_day) values(p_post_id,auth.uid(),current_date)
  on conflict(post_id,viewer_id,view_day) do nothing;
 end if;
end $$;
revoke all on function public.record_veyra_post_view(uuid) from public;
grant execute on function public.record_veyra_post_view(uuid) to authenticated;

create or replace function public.get_veyra_creator_insights(p_days integer default 30)
returns table(total_posts bigint,total_likes bigint,total_comments bigint,total_views bigint,total_followers bigint,period_days integer)
language sql stable security definer set search_path=public as $$
 select
  (select count(*) from public.posts p where p.author_id=auth.uid() and p.created_at>=now()-make_interval(days=>least(greatest(coalesce(p_days,30),7),90))),
  (select count(*) from public.likes l join public.posts p on p.id=l.post_id where p.author_id=auth.uid() and l.created_at>=now()-make_interval(days=>least(greatest(coalesce(p_days,30),7),90))),
  (select count(*) from public.comments c join public.posts p on p.id=c.post_id where p.author_id=auth.uid() and c.created_at>=now()-make_interval(days=>least(greatest(coalesce(p_days,30),7),90))),
  (select count(*) from public.post_views v join public.posts p on p.id=v.post_id where p.author_id=auth.uid() and v.created_at>=now()-make_interval(days=>least(greatest(coalesce(p_days,30),7),90))),
  (select count(*) from public.follows f where f.followed_id=auth.uid() and f.status='accepted'),
  least(greatest(coalesce(p_days,30),7),90);
$$;
revoke all on function public.get_veyra_creator_insights(integer) from public;
grant execute on function public.get_veyra_creator_insights(integer) to authenticated;

create or replace function public.get_veyra_reels(p_limit integer default 30)
returns table(post_id uuid,author_id uuid,username text,display_name text,avatar_url text,caption text,created_at timestamptz,storage_path text,media_type text)
language sql stable security definer set search_path=public as $$
 select p.id,p.author_id,pr.username,pr.display_name,pr.avatar_url,p.caption,p.created_at,pm.storage_path,pm.media_type
 from public.posts p join public.profiles pr on pr.id=p.author_id
 join public.post_media pm on pm.post_id=p.id and pm.media_type='video'
 where p.author_id<>auth.uid()
 and p.visibility='public' and p.is_removed=false
 and not pr.is_private and pr.account_status='active'
 and not public.veyra_is_blocked(auth.uid(),p.author_id)
 order by p.created_at desc limit least(greatest(coalesce(p_limit,30),1),60);
$$;
revoke all on function public.get_veyra_reels(integer) from public;
grant execute on function public.get_veyra_reels(integer) to authenticated;

create or replace function public.get_veyra_story_feed()
returns table(story_id uuid,author_id uuid,username text,display_name text,avatar_url text,media_path text,media_type text,audience text,created_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path=public as $$
 select s.id,s.author_id,p.username,p.display_name,p.avatar_url,s.media_path,s.media_type,s.audience,s.created_at,s.expires_at
 from public.stories s join public.profiles p on p.id=s.author_id
 where s.expires_at>now() and (
  s.author_id=auth.uid()
  or (not public.veyra_is_blocked(auth.uid(),s.author_id)
   and exists(select 1 from public.profiles sp where sp.id=s.author_id and (not sp.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=s.author_id and f.status='accepted')))
   and (s.audience='followers' or public.veyra_is_close_friend(s.author_id,auth.uid()))
  )
 )
 order by s.created_at desc limit 100;
$$;
revoke all on function public.get_veyra_story_feed() from public;
grant execute on function public.get_veyra_story_feed() to authenticated;

-- Private post media bucket used by Reels and signed media previews.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('post-media','post-media',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict(id) do nothing;
drop policy if exists "Read post media for visible posts" on storage.objects;
create policy "Read post media for visible posts" on storage.objects for select to authenticated
using(bucket_id='post-media' and exists(
 select 1 from public.post_media pm join public.posts p on p.id=pm.post_id
 where pm.storage_path=name and (
  p.author_id=auth.uid() or (
   p.is_removed=false
   and exists(select 1 from public.profiles pr where pr.id=p.author_id and pr.account_status='active')
   and not public.veyra_is_blocked(auth.uid(),p.author_id)
   and ((p.visibility='public' and exists(select 1 from public.profiles pr where pr.id=p.author_id and
     (not pr.is_private or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.author_id and f.status='accepted'))))
    or (p.visibility='followers' and exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.author_id and f.status='accepted')))
  )
 )
));
drop policy if exists "Authenticated members upload post media" on storage.objects;
create policy "Authenticated members upload post media" on storage.objects for insert to authenticated
with check(bucket_id='post-media' and owner_id=auth.uid()::text);
drop policy if exists "Members delete their own post media" on storage.objects;
create policy "Members delete their own post media" on storage.objects for delete to authenticated
using(bucket_id='post-media' and owner_id=auth.uid()::text);

-- Private story uploads. The app creates a signed URL only after the viewer has passed story RLS.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('veyra-stories','veyra-stories',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
on conflict(id) do update set public=false,file_size_limit=52428800;
drop policy if exists "Users upload their own story media" on storage.objects;
create policy "Users upload their own story media" on storage.objects for insert to authenticated
with check(bucket_id='veyra-stories' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Story owners manage their media" on storage.objects;
create policy "Story owners manage their media" on storage.objects for delete to authenticated
using(bucket_id='veyra-stories' and owner_id=auth.uid()::text);

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='story_reactions') then alter publication supabase_realtime add table public.story_reactions; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='story_replies') then alter publication supabase_realtime add table public.story_replies; end if;
 end if;
end $$;
