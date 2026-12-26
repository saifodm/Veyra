-- Fix the post-publish hashtag trigger: every UPDATE must have a WHERE clause.
-- Recalculate only rows whose stored usage count is stale.
create or replace function public.refresh_veyra_post_hashtags()
returns trigger language plpgsql security definer set search_path=public
as $$
declare found_tag text; hashtag_id uuid;
begin
  delete from public.veyra_post_hashtags where post_id=new.id;
  if new.is_removed then
    update public.veyra_hashtags h
      set usage_count=(select count(*) from public.veyra_post_hashtags ph where ph.hashtag_id=h.id),
          updated_at=now()
      where h.usage_count is distinct from
        (select count(*) from public.veyra_post_hashtags ph where ph.hashtag_id=h.id);
    return new;
  end if;

  for found_tag in
    select distinct lower(m[1])
    from regexp_matches(coalesce(new.caption,''),'#([A-Za-z0-9_]{2,40})','g') as m
  loop
    insert into public.veyra_hashtags(tag,usage_count,updated_at)
      values(found_tag,0,now())
      on conflict(tag) do update set updated_at=now()
      returning id into hashtag_id;
    insert into public.veyra_post_hashtags(post_id,hashtag_id)
      values(new.id,hashtag_id) on conflict do nothing;
  end loop;

  update public.veyra_hashtags h
    set usage_count=(select count(*) from public.veyra_post_hashtags ph where ph.hashtag_id=h.id),
        updated_at=now()
    where h.usage_count is distinct from
      (select count(*) from public.veyra_post_hashtags ph where ph.hashtag_id=h.id);
  return new;
end;
$$;

-- Story reactions use the existing Veyra notifications inbox and realtime table.
alter table public.veyra_notifications
  drop constraint if exists veyra_notifications_type_check;
alter table public.veyra_notifications
  add constraint veyra_notifications_type_check
  check(type in ('like','comment','follow','mention','report','staff','story_reaction'));

create or replace function public.notify_veyra_story_reaction(p_story_id uuid,p_emoji text)
returns void language plpgsql security definer set search_path=public
as $$
declare story_owner uuid; actor_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select author_id into story_owner
    from public.stories
    where id=p_story_id and expires_at>now();
  if story_owner is null then raise exception 'Story not found'; end if;
  if story_owner=auth.uid() then return; end if;
  if not public.veyra_can_view_story(p_story_id) then
    raise exception 'You cannot react to this story';
  end if;
  select coalesce(nullif(display_name,''),username) into actor_name
    from public.profiles where id=auth.uid();
  insert into public.veyra_notifications(user_id,actor_id,type,entity_id,message)
  values(story_owner,auth.uid(),'story_reaction',p_story_id,
    coalesce(actor_name,'Someone')||' reacted to your story with '||p_emoji);
end;
$$;
revoke all on function public.notify_veyra_story_reaction(uuid,text) from public;
grant execute on function public.notify_veyra_story_reaction(uuid,text) to authenticated;
