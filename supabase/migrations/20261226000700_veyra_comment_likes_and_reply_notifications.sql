-- Per-comment likes and notifications when someone replies to a comment.
create table if not exists public.comment_likes (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(comment_id,user_id)
);
alter table public.comment_likes enable row level security;
drop policy if exists "Comment likes are visible to signed-in users" on public.comment_likes;
create policy "Comment likes are visible to signed-in users"
  on public.comment_likes for select to authenticated using (true);
drop policy if exists "Users can like comments" on public.comment_likes;
create policy "Users can like comments"
  on public.comment_likes for insert to authenticated with check (user_id=auth.uid());
drop policy if exists "Users can unlike comments" on public.comment_likes;
create policy "Users can unlike comments"
  on public.comment_likes for delete to authenticated using (user_id=auth.uid());
grant select,insert,delete on public.comment_likes to authenticated;

-- Add the reply notification type without disturbing existing notification types.
alter table public.veyra_notifications
  drop constraint if exists veyra_notifications_type_check;
alter table public.veyra_notifications
  add constraint veyra_notifications_type_check
  check(type in ('like','comment','reply','follow','mention','report','staff','story_reaction'));

create or replace function public.notify_veyra_comment_reply()
returns trigger language plpgsql security definer set search_path=public
as $$
declare parent_author uuid; actor_name text; post_caption text;
begin
  if new.parent_id is null then return new; end if;
  select author_id into parent_author from public.comments where id=new.parent_id;
  if parent_author is null or parent_author=new.author_id then return new; end if;
  select coalesce(nullif(display_name,''),username) into actor_name
    from public.profiles where id=new.author_id;
  select p.caption into post_caption from public.posts p where p.id=new.post_id;
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(parent_author,new.author_id,'reply',new.id,
    coalesce(actor_name,'Someone')||' replied to your comment'||case when coalesce(post_caption,'')<>'' then ' on your post' else '' end);
  return new;
end;
$$;

drop trigger if exists veyra_comment_reply_notification on public.comments;
create trigger veyra_comment_reply_notification
  after insert on public.comments
  for each row execute function public.notify_veyra_comment_reply();

revoke all on function public.notify_veyra_comment_reply() from public;
grant execute on function public.notify_veyra_comment_reply() to authenticated;
