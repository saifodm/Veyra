alter table public.posts
  add column if not exists hashtags text[] not null default '{}',
  add column if not exists location text;

create index if not exists posts_hashtags_gin_idx
  on public.posts using gin (hashtags);

comment on column public.posts.hashtags is 'Hashtags attached to the post, stored without the leading #.';
comment on column public.posts.location is 'Optional location label supplied by the post author.';
