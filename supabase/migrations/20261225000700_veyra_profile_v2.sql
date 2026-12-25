-- Veyra Profile 2.0: profile tabs, saved/tagged posts, pins, highlights and privacy preferences.
alter table public.profiles
  add column if not exists show_activity_status boolean not null default false,
  add column if not exists allow_mentions text not null default 'everyone',
  add column if not exists allow_tags text not null default 'everyone',
  add column if not exists allow_comments text not null default 'everyone';

alter table public.profiles drop constraint if exists profiles_allow_mentions_check;
alter table public.profiles add constraint profiles_allow_mentions_check check (allow_mentions in ('everyone','followers','none'));
alter table public.profiles drop constraint if exists profiles_allow_tags_check;
alter table public.profiles add constraint profiles_allow_tags_check check (allow_tags in ('everyone','followers','none'));
alter table public.profiles drop constraint if exists profiles_allow_comments_check;
alter table public.profiles add constraint profiles_allow_comments_check check (allow_comments in ('everyone','followers','none'));

create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.saved_posts enable row level security;
drop policy if exists "Users read their saved posts" on public.saved_posts;
create policy "Users read their saved posts" on public.saved_posts for select using (auth.uid() = user_id);
drop policy if exists "Users save visible posts" on public.saved_posts;
create policy "Users save visible posts" on public.saved_posts for insert with check (
  auth.uid() = user_id and exists (select 1 from public.posts p where p.id = post_id)
);
drop policy if exists "Users unsave their posts" on public.saved_posts;
create policy "Users unsave their posts" on public.saved_posts for delete using (auth.uid() = user_id);

create table if not exists public.post_tags (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  tagged_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, tagged_user_id)
);
alter table public.post_tags enable row level security;
drop policy if exists "Tags readable with visible posts" on public.post_tags;
create policy "Tags readable with visible posts" on public.post_tags for select using (
  exists (select 1 from public.posts p where p.id = post_id)
);
drop policy if exists "Post authors manage tags" on public.post_tags;
create policy "Post authors manage tags" on public.post_tags for insert with check (
  exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
  and exists (
    select 1 from public.profiles target
    where target.id = tagged_user_id
      and target.allow_tags <> 'none'
      and (target.allow_tags <> 'followers' or exists (
        select 1 from public.follows f
        where f.follower_id = auth.uid() and f.followed_id = target.id and f.status = 'accepted'
      ))
  )
);
drop policy if exists "Post authors or tagged users remove tags" on public.post_tags;
create policy "Post authors or tagged users remove tags" on public.post_tags for delete using (
  tagged_user_id = auth.uid()
  or exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
);

create table if not exists public.profile_pins (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  position integer not null default 0 check (position between 0 and 2),
  created_at timestamptz not null default now(),
  primary key (profile_id, post_id),
  unique (profile_id, position)
);
alter table public.profile_pins enable row level security;
drop policy if exists "Pins visible with profile" on public.profile_pins;
create policy "Pins visible with profile" on public.profile_pins for select using (
  profile_id = auth.uid()
  or exists (
    select 1 from public.profiles p where p.id = profile_id and (
      not p.is_private or exists (
        select 1 from public.follows f where f.follower_id = auth.uid()
          and f.followed_id = p.id and f.status = 'accepted'
      )
    )
  )
);
drop policy if exists "Owners manage profile pins" on public.profile_pins;
create policy "Owners manage profile pins" on public.profile_pins for all using (profile_id = auth.uid())
with check (
  profile_id = auth.uid()
  and exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid())
);

create table if not exists public.profile_highlights (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Highlight' check (char_length(title) between 1 and 30),
  image_url text not null,
  created_at timestamptz not null default now()
);
create index if not exists profile_highlights_owner_created_idx on public.profile_highlights(profile_id, created_at desc);
alter table public.profile_highlights enable row level security;
drop policy if exists "Highlights visible with profile" on public.profile_highlights;
create policy "Highlights visible with profile" on public.profile_highlights for select using (
  profile_id = auth.uid()
  or exists (
    select 1 from public.profiles p where p.id = profile_id and (
      not p.is_private or exists (
        select 1 from public.follows f where f.follower_id = auth.uid()
          and f.followed_id = p.id and f.status = 'accepted'
      )
    )
  )
);
drop policy if exists "Owners create highlights" on public.profile_highlights;
create policy "Owners create highlights" on public.profile_highlights for insert with check (profile_id = auth.uid());
drop policy if exists "Owners delete highlights" on public.profile_highlights;
create policy "Owners delete highlights" on public.profile_highlights for delete using (profile_id = auth.uid());

-- Keep the pin limit enforced by the database as well as by the profile UI.
create or replace function public.limit_profile_pins()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (select count(*) from public.profile_pins where profile_id = new.profile_id and post_id <> new.post_id) >= 3 then
    raise exception 'A profile can pin at most three posts';
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_profile_pin_limit on public.profile_pins;
create trigger enforce_profile_pin_limit before insert or update on public.profile_pins
for each row execute function public.limit_profile_pins();


-- Enforce the profile owner's comment preference for new comments.
drop policy if exists "Users comment on visible posts" on public.comments;
create policy "Users comment on visible posts" on public.comments for insert with check (
  auth.uid() = author_id
  and exists (
    select 1
    from public.posts p
    join public.profiles owner_profile on owner_profile.id = p.author_id
    where p.id = post_id
      and (
        owner_profile.allow_comments = 'everyone'
        or (
          owner_profile.allow_comments = 'followers'
          and exists (
            select 1 from public.follows f
            where f.follower_id = auth.uid()
              and f.followed_id = owner_profile.id
              and f.status = 'accepted'
          )
        )
      )
  )
);
