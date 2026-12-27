-- Staff content review and removal tools for posts/reels, stories and comments.
create or replace function public.list_veyra_staff_content(
  p_type text default 'all',
  p_search text default '',
  p_limit integer default 100
)
returns table(content_type text,content_id uuid,author_id uuid,author_username text,content_text text,created_at timestamptz,visibility text,media_type text)
language plpgsql
security definer
set search_path = public
as $veyra_list_staff_content$
begin
  if public.veyra_staff_current_role() not in ('owner','admin','moderator') then
    raise exception 'Staff permission required';
  end if;
  if p_type not in ('all','post','story','comment') then
    raise exception 'Invalid content type';
  end if;
  return query
    select q.content_type,q.content_id,q.author_id,q.author_username,q.content_text,q.created_at,q.visibility,q.media_type
    from (
      select 'post'::text as content_type,p.id as content_id,p.author_id,pr.username as author_username,
             p.caption as content_text,p.created_at,p.visibility,
             coalesce(pm.media_type,'text') as media_type
      from public.posts p
      left join public.profiles pr on pr.id=p.author_id
      left join lateral (select m.media_type from public.post_media m where m.post_id=p.id order by m.position limit 1) pm on true
      union all
      select 'story'::text,s.id,s.author_id,pr.username,
             '[Story media]'::text,s.created_at,'followers'::text,s.media_type
      from public.stories s
      left join public.profiles pr on pr.id=s.author_id
      union all
      select 'comment'::text,c.id,c.author_id,pr.username,
             c.body,c.created_at,'comment'::text,'text'::text
      from public.comments c
      left join public.profiles pr on pr.id=c.author_id
    ) q
    where (p_type='all' or q.content_type=p_type)
      and (coalesce(btrim(p_search),'')='' or
           coalesce(q.author_username,'') ilike '%'||btrim(p_search)||'%' or
           coalesce(q.content_text,'') ilike '%'||btrim(p_search)||'%')
    order by q.created_at desc
    limit greatest(1,least(coalesce(p_limit,100),200));
end;
$veyra_list_staff_content$;

create or replace function public.delete_veyra_staff_content(p_type text,p_content_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $veyra_delete_staff_content$
declare v_author uuid;
begin
  if public.veyra_staff_current_role() not in ('owner','admin','moderator') then
    raise exception 'Staff permission required';
  end if;
  if p_type='post' then
    select author_id into v_author from public.posts where id=p_content_id;
    delete from public.posts where id=p_content_id;
  elsif p_type='story' then
    select author_id into v_author from public.stories where id=p_content_id;
    delete from public.stories where id=p_content_id;
  elsif p_type='comment' then
    select author_id into v_author from public.comments where id=p_content_id;
    delete from public.comments where id=p_content_id;
  else
    raise exception 'Invalid content type';
  end if;
  if not found then raise exception 'Content not found'; end if;
  insert into public.veyra_staff_audit_events(actor_id,action,target_type,target_id,details)
  values(auth.uid(),'content_removed',p_type,p_content_id::text,
         jsonb_build_object('content_author_id',v_author));
end;
$veyra_delete_staff_content$;

grant execute on function public.list_veyra_staff_content(text,text,integer) to authenticated;
grant execute on function public.delete_veyra_staff_content(text,uuid) to authenticated;
