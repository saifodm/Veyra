-- Veyra live homepage, presence, quick chat and private location sharing.
create table if not exists public.veyra_user_preferences(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 show_online boolean not null default true,
 sound_enabled boolean not null default true,
 sound_name text not null default 'soft',
 home_layout jsonb not null default '{"trending":true,"suggestions":true,"activity":true}'::jsonb,
 updated_at timestamptz not null default now()
);
alter table public.veyra_user_preferences enable row level security;
drop policy if exists "Users manage own Veyra preferences" on public.veyra_user_preferences;
create policy "Users manage own Veyra preferences" on public.veyra_user_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table if not exists public.veyra_presence(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 is_online boolean not null default false,
 is_typing_in uuid,
 last_seen timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.veyra_presence enable row level security;
drop policy if exists "Presence visible to signed in users" on public.veyra_presence;
create policy "Presence visible to signed in users" on public.veyra_presence for select to authenticated using(
 user_id=auth.uid()
 or (exists(select 1 from public.veyra_user_preferences pref where pref.user_id=veyra_presence.user_id and pref.show_online=true)
     and (not exists(select 1 from public.profiles p where p.id=veyra_presence.user_id and p.is_private)
       or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=veyra_presence.user_id and f.status='accepted')))
);
drop policy if exists "Users update own presence" on public.veyra_presence;
create policy "Users update own presence" on public.veyra_presence for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table if not exists public.veyra_location_shares(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 latitude double precision not null check(latitude between -90 and 90),
 longitude double precision not null check(longitude between -180 and 180),
 expires_at timestamptz not null,
 created_at timestamptz not null default now(),
 check(owner_id<>recipient_id)
);
alter table public.veyra_location_shares enable row level security;
drop policy if exists "Location share visible to sender and recipient" on public.veyra_location_shares;
create policy "Location share visible to sender and recipient" on public.veyra_location_shares for select to authenticated using((owner_id=auth.uid() or recipient_id=auth.uid()) and expires_at>now());
drop policy if exists "Users create own location shares" on public.veyra_location_shares;
create policy "Users create own location shares" on public.veyra_location_shares for insert to authenticated with check(owner_id=auth.uid() and expires_at>now() and expires_at<=now()+interval '24 hours');
drop policy if exists "Users stop own location shares" on public.veyra_location_shares;
create policy "Users stop own location shares" on public.veyra_location_shares for delete to authenticated using(owner_id=auth.uid());

create or replace function public.set_veyra_presence(p_online boolean,p_typing_in uuid default null)
returns void language plpgsql security definer set search_path=public
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_typing_in is not null and not exists(select 1 from public.conversation_members where conversation_id=p_typing_in and user_id=auth.uid()) then raise exception 'Conversation access required'; end if;
 insert into public.veyra_presence(user_id,is_online,is_typing_in,last_seen,updated_at)
 values(auth.uid(),p_online,p_typing_in,now(),now())
 on conflict(user_id) do update set is_online=excluded.is_online,is_typing_in=excluded.is_typing_in,last_seen=case when excluded.is_online then now() else veyra_presence.last_seen end,updated_at=now();
end;
$$;
create or replace function public.get_veyra_trending_now()
returns table(tag text,usage_count bigint,creator_count bigint)
language sql stable security definer set search_path=public
as $$
 select h.tag,h.usage_count,count(distinct po.author_id)
 from public.veyra_hashtags h
 left join public.veyra_post_hashtags ph on ph.hashtag_id=h.id
 left join public.posts po on po.id=ph.post_id and po.is_removed=false and po.visibility='public'
 where h.usage_count>0 group by h.id order by h.usage_count desc,h.updated_at desc limit 12;
$$;
revoke all on function public.set_veyra_presence(boolean,uuid) from public;
revoke all on function public.get_veyra_trending_now() from public;
grant execute on function public.set_veyra_presence(boolean,uuid) to authenticated;
grant execute on function public.get_veyra_trending_now() to authenticated;

insert into public.veyra_user_preferences(user_id)
select id from public.profiles on conflict(user_id) do nothing;


insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('veyra-chat-media','veyra-chat-media',false,52428800,array['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/webm','audio/ogg','audio/mp4'])
on conflict(id) do update set public=false,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Chat members upload conversation media" on storage.objects;
create policy "Chat members upload conversation media" on storage.objects for insert to authenticated with check(
 bucket_id='veyra-chat-media' and exists(
  select 1 from public.conversation_members cm where cm.conversation_id=(storage.foldername(name))[1]::uuid and cm.user_id=auth.uid()
 )
);
drop policy if exists "Chat members read conversation media" on storage.objects;
create policy "Chat members read conversation media" on storage.objects for select to authenticated using(
 bucket_id='veyra-chat-media' and exists(
  select 1 from public.conversation_members cm where cm.conversation_id=(storage.foldername(name))[1]::uuid and cm.user_id=auth.uid()
 )
);

drop policy if exists "Users update own active location shares" on public.veyra_location_shares;
create policy "Users update own active location shares" on public.veyra_location_shares for update to authenticated using(owner_id=auth.uid() and expires_at>now()) with check(owner_id=auth.uid() and expires_at>now());

-- Resolve PL/pgSQL output-column ambiguity in Explore media selection.
create or replace function public.get_veyra_explore()
returns table(post_id uuid,caption text,created_at timestamptz,author_id uuid,username text,display_name text,avatar_url text,media_path text,media_type text)
language plpgsql stable security definer set search_path=public
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 return query
 select p.id,p.caption,p.created_at,p.author_id,pr.username,pr.display_name,pr.avatar_url,pm.storage_path,pm.media_type
 from public.posts p join public.profiles pr on pr.id=p.author_id
 left join lateral(select post_media.storage_path,post_media.media_type from public.post_media where post_media.post_id=p.id order by post_media.position limit 1) pm on true
 where p.visibility='public' and p.is_removed=false and pr.is_private=false and pr.account_status='active'
 order by p.created_at desc limit 60;
end;
$$;

create or replace function public.ensure_veyra_user_preferences()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 insert into public.veyra_user_preferences(user_id) values(new.id) on conflict(user_id) do nothing;
 return new;
end;
$$;
drop trigger if exists ensure_veyra_user_preferences_after_profile on public.profiles;
create trigger ensure_veyra_user_preferences_after_profile after insert on public.profiles
for each row execute function public.ensure_veyra_user_preferences();

create or replace function public.get_veyra_trending_posts()
returns table(post_id uuid,caption text,username text,likes_count bigint)
language sql stable security definer set search_path=public
as $$
 select po.id,po.caption,pr.username,count(l.user_id) as likes_count
 from public.posts po join public.profiles pr on pr.id=po.author_id
 left join public.likes l on l.post_id=po.id
 where po.visibility='public' and po.is_removed=false and pr.is_private=false and pr.account_status='active'
 group by po.id,po.caption,pr.username order by count(l.user_id) desc,po.created_at desc limit 8;
$$;
create or replace function public.get_veyra_trending_creators()
returns table(user_id uuid,username text,display_name text,avatar_url text,follower_count bigint)
language sql stable security definer set search_path=public
as $$
 select pr.id,pr.username,pr.display_name,pr.avatar_url,count(f.follower_id) as follower_count
 from public.profiles pr left join public.follows f on f.followed_id=pr.id and f.status='accepted'
 where pr.account_status='active' and pr.is_private=false
 group by pr.id,pr.username,pr.display_name,pr.avatar_url
 order by count(f.follower_id) desc limit 8;
$$;
revoke all on function public.get_veyra_trending_posts() from public;
revoke all on function public.get_veyra_trending_creators() from public;
grant execute on function public.get_veyra_trending_posts() to authenticated;
grant execute on function public.get_veyra_trending_creators() to authenticated;
