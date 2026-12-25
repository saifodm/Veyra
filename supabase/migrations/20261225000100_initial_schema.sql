-- Veyra initial schema. Apply in a Supabase project after reviewing.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 30),
  display_name text not null default '',
  bio text not null default '',
  avatar_url text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '',
  visibility text not null default 'public' check (visibility in ('public','followers')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  media_type text not null check (media_type in ('image','video')),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followed_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2200),
  created_at timestamptz not null default now()
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  media_path text not null,
  media_type text not null check (media_type in ('image','video')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists posts_author_created_idx on public.posts(author_id, created_at desc);
create index if not exists comments_post_created_idx on public.comments(post_id, created_at);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);
create index if not exists stories_expiry_idx on public.stories(expires_at);

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.stories enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- Profiles: public profile discovery; owners can update their own profile.
create policy "Profiles are readable according to privacy" on public.profiles for select using (
  id = auth.uid()
  or not is_private
  or exists (
    select 1 from public.follows f
    where f.follower_id = auth.uid() and f.followed_id = profiles.id and f.status = 'accepted'
  )
);
create policy "Users create own profile" on public.profiles for insert with check (auth.uid() = id);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Initial posts are readable when public; author manages their own posts.
create policy "Posts respect account and post visibility" on public.posts for select using (
  author_id = auth.uid()
  or (
    visibility = 'public'
    and exists (
      select 1 from public.profiles owner_profile
      where owner_profile.id = posts.author_id
        and (
          not owner_profile.is_private
          or exists (
            select 1 from public.follows f
            where f.follower_id = auth.uid()
              and f.followed_id = posts.author_id
              and f.status = 'accepted'
          )
        )
    )
  )
  or (
    visibility = 'followers'
    and exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid()
        and f.followed_id = posts.author_id
        and f.status = 'accepted'
    )
  )
);
create policy "Authors create posts" on public.posts for insert with check (author_id = auth.uid());
create policy "Authors update posts" on public.posts for update using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "Authors delete posts" on public.posts for delete using (author_id = auth.uid());

create policy "Post media readable with post" on public.post_media for select using (
  exists (select 1 from public.posts p where p.id = post_id)
);
create policy "Authors manage post media" on public.post_media for all using (
  exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
) with check (
  exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
);

create policy "Follows readable by involved users" on public.follows for select using (auth.uid() = follower_id or auth.uid() = followed_id);
create policy "Users request or follow public accounts" on public.follows for insert with check (
  auth.uid() = follower_id
  and (
    status = 'pending'
    or (
      status = 'accepted'
      and exists (select 1 from public.profiles p where p.id = followed_id and not p.is_private)
    )
  )
);
create policy "Users remove own follows" on public.follows for delete using (auth.uid() = follower_id or auth.uid() = followed_id);

create policy "Likes readable with visible post" on public.likes for select using (
  exists (select 1 from public.posts p where p.id = post_id)
);
create policy "Users like visible posts" on public.likes for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.posts p where p.id = post_id)
);
create policy "Users remove own likes" on public.likes for delete using (auth.uid() = user_id);

create policy "Comments readable with visible post" on public.comments for select using (
  exists (select 1 from public.posts p where p.id = post_id)
);
create policy "Users comment on visible posts" on public.comments for insert with check (
  auth.uid() = author_id
  and exists (select 1 from public.posts p where p.id = post_id)
);
create policy "Users delete own comments" on public.comments for delete using (auth.uid() = author_id);

create policy "Active stories respect account privacy" on public.stories for select using (
  expires_at > now()
  and (
    author_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = stories.author_id
        and (
          not p.is_private
          or exists (
            select 1 from public.follows f
            where f.follower_id = auth.uid()
              and f.followed_id = stories.author_id
              and f.status = 'accepted'
          )
        )
    )
  )
);
create policy "Users create own stories" on public.stories for insert with check (auth.uid() = author_id);
create policy "Users delete own stories" on public.stories for delete using (auth.uid() = author_id);

-- Conversation metadata and messages are restricted to members.
create policy "Members read conversations" on public.conversations for select using (
  exists (select 1 from public.conversation_members cm where cm.conversation_id = id and cm.user_id = auth.uid())
);
create policy "Members read membership" on public.conversation_members for select using (
  exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid())
);
-- Membership creation is disabled until a server-validated invitation flow is implemented.
create policy "Members read messages" on public.messages for select using (
  exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid())
);
create policy "Members send messages as themselves" on public.messages for insert with check (
  auth.uid() = sender_id and exists (
    select 1 from public.conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid()
  )
);


-- Private-account follow requests can only be accepted or declined by the account owner.
create or replace function public.respond_to_follow_request(p_follower_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_accept then
    update public.follows
      set status = 'accepted'
      where follower_id = p_follower_id
        and followed_id = auth.uid()
        and status = 'pending';
    if not found then
      raise exception 'Pending follow request not found';
    end if;
  else
    delete from public.follows
      where follower_id = p_follower_id
        and followed_id = auth.uid()
        and status = 'pending';
    if not found then
      raise exception 'Pending follow request not found';
    end if;
  end if;
end;
$$;

revoke all on function public.respond_to_follow_request(uuid, boolean) from public;
grant execute on function public.respond_to_follow_request(uuid, boolean) to authenticated;

-- Create a profile row whenever a new auth user registers.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  candidate text;
begin
  candidate := coalesce(nullif(new.raw_user_meta_data->>'username',''), 'user_' || substr(new.id::text,1,8));
  insert into public.profiles (id, username, display_name)
  values (new.id, candidate, coalesce(new.raw_user_meta_data->>'display_name',''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();