-- Veyra: create inbox notifications from database events, not only from UI actions.
-- Ensure the notification type used for comment replies is accepted,
-- even when an earlier optional migration was not applied yet.
alter table public.veyra_notifications
  drop constraint if exists veyra_notifications_type_check;
alter table public.veyra_notifications
  add constraint veyra_notifications_type_check
  check(type in ('like','comment','reply','follow','mention','report','staff','story_reaction'));


-- This covers post likes, comments, comment replies, comment likes, follows,
-- story replies and story reactions. Self-notifications are always suppressed.

create or replace function public.veyra_notification_actor_name(p_actor uuid)
returns text language sql stable security definer set search_path=public
as $$
  select coalesce(nullif(p.display_name,''),nullif(p.username,''),'Someone')
  from public.profiles p where p.id=p_actor
$$;

-- Post likes -> post author.
create or replace function public.notify_veyra_post_like()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid; actor_name text;
begin
  select author_id into owner_id from public.posts where id=new.post_id;
  if owner_id is null or owner_id=new.user_id then return new; end if;
  actor_name:=public.veyra_notification_actor_name(new.user_id);
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.user_id,'like',new.post_id,actor_name||' liked your post');
  return new;
end $$;
drop trigger if exists veyra_post_like_notification on public.likes;
create trigger veyra_post_like_notification after insert on public.likes
for each row execute function public.notify_veyra_post_like();

-- Top-level comments -> post author. Replies -> parent comment author and,
-- when different, the post author too.
create or replace function public.notify_veyra_comment_activity()
returns trigger language plpgsql security definer set search_path=public
as $$
declare post_owner uuid; parent_owner uuid; actor_name text;
begin
  select author_id into post_owner from public.posts where id=new.post_id;
  actor_name:=public.veyra_notification_actor_name(new.author_id);
  if new.parent_id is null then
    if post_owner is not null and post_owner<>new.author_id then
      insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
      values(post_owner,new.author_id,'comment',new.id,actor_name||' commented on your post');
    end if;
  else
    select author_id into parent_owner from public.comments where id=new.parent_id;
    if parent_owner is not null and parent_owner<>new.author_id then
      insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
      values(parent_owner,new.author_id,'reply',new.id,actor_name||' replied to your comment');
    end if;
    if post_owner is not null and post_owner<>new.author_id and post_owner is distinct from parent_owner then
      insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
      values(post_owner,new.author_id,'comment',new.id,actor_name||' replied in a comment on your post');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists veyra_comment_reply_notification on public.comments;
drop trigger if exists veyra_comment_activity_notification on public.comments;
create trigger veyra_comment_activity_notification after insert on public.comments
for each row execute function public.notify_veyra_comment_activity();

-- Comment likes -> comment author.
create or replace function public.notify_veyra_comment_like()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid; actor_name text;
begin
  select author_id into owner_id from public.comments where id=new.comment_id;
  if owner_id is null or owner_id=new.user_id then return new; end if;
  actor_name:=public.veyra_notification_actor_name(new.user_id);
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.user_id,'comment',new.comment_id,actor_name||' liked your comment');
  return new;
end $$;
drop trigger if exists veyra_comment_like_notification on public.comment_likes;
create trigger veyra_comment_like_notification after insert on public.comment_likes
for each row execute function public.notify_veyra_comment_like();

-- Follow requests and accepted follows -> followed account.
create or replace function public.notify_veyra_follow_activity()
returns trigger language plpgsql security definer set search_path=public
as $$
declare actor_name text; event_message text;
begin
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  if new.status not in ('pending','accepted') then return new; end if;
  if new.follower_id=new.followed_id then return new; end if;
  actor_name:=public.veyra_notification_actor_name(new.follower_id);
  event_message:=case when new.status='pending' then actor_name||' requested to follow you' else actor_name||' started following you' end;
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(new.followed_id,new.follower_id,'follow',new.follower_id,event_message);
  return new;
end $$;
drop trigger if exists veyra_follow_activity_notification on public.follows;
create trigger veyra_follow_activity_notification
after insert or update of status on public.follows
for each row execute function public.notify_veyra_follow_activity();

-- Story replies -> story author.
create or replace function public.notify_veyra_story_reply()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid; actor_name text;
begin
  select author_id into owner_id from public.stories where id=new.story_id;
  if owner_id is null or owner_id=new.sender_id then return new; end if;
  actor_name:=public.veyra_notification_actor_name(new.sender_id);
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.sender_id,'story_reaction',new.story_id,actor_name||' replied to your story');
  return new;
end $$;
drop trigger if exists veyra_story_reply_notification on public.story_replies;
create trigger veyra_story_reply_notification after insert on public.story_replies
for each row execute function public.notify_veyra_story_reply();

-- Story reactions -> story author. This replaces reliance on the client calling
-- notify_veyra_story_reaction, so reactions from any client are notified.
create or replace function public.notify_veyra_story_reaction_insert()
returns trigger language plpgsql security definer set search_path=public
as $$
declare owner_id uuid; actor_name text;
begin
  select author_id into owner_id from public.stories where id=new.story_id;
  if owner_id is null or owner_id=new.user_id then return new; end if;
  if tg_op='UPDATE' and old.emoji is not distinct from new.emoji then return new; end if;
  actor_name:=public.veyra_notification_actor_name(new.user_id);
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(owner_id,new.user_id,'story_reaction',new.story_id,actor_name||' reacted to your story with '||new.emoji);
  return new;
end $$;
drop trigger if exists veyra_story_reaction_notification on public.story_reactions;
create trigger veyra_story_reaction_notification
after insert or update of emoji on public.story_reactions
for each row execute function public.notify_veyra_story_reaction_insert();

revoke all on function public.veyra_notification_actor_name(uuid) from public;
revoke all on function public.notify_veyra_post_like() from public;
revoke all on function public.notify_veyra_comment_activity() from public;
revoke all on function public.notify_veyra_comment_like() from public;
revoke all on function public.notify_veyra_follow_activity() from public;
revoke all on function public.notify_veyra_story_reply() from public;
revoke all on function public.notify_veyra_story_reaction_insert() from public;
