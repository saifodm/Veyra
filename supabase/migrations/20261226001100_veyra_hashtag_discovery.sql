-- Public hashtag discovery: exact usage counts and matching public posts.
create or replace function public.get_veyra_hashtag_suggestions(p_prefix text default '')
returns table(tag text, usage_count bigint)
language sql stable security definer set search_path=public
as $$
  select lower(trim(h.tag)) as tag, count(*)::bigint as usage_count
  from public.posts p
  join public.profiles pr on pr.id=p.author_id
  cross join lateral unnest(coalesce(p.hashtags,'{}'::text[])) as h(tag)
  where p.visibility='public'
    and p.is_removed=false
    and pr.is_private=false
    and pr.account_status='active'
    and not public.veyra_is_blocked(auth.uid(),p.author_id)
    and lower(trim(h.tag)) like lower(trim(coalesce(p_prefix,''))) || '%'
  group by lower(trim(h.tag))
  order by count(*) desc, lower(trim(h.tag)) asc
  limit 8;
$$;
revoke all on function public.get_veyra_hashtag_suggestions(text) from public;
grant execute on function public.get_veyra_hashtag_suggestions(text) to authenticated;

create or replace function public.get_veyra_posts_by_hashtag(p_tag text)
returns table(post_id uuid,caption text,created_at timestamptz,author_id uuid,username text,display_name text,avatar_url text,media_path text,media_type text)
language plpgsql stable security definer set search_path=public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return query
  select p.id,p.caption,p.created_at,p.author_id,pr.username,pr.display_name,pr.avatar_url,pm.storage_path,pm.media_type
  from public.posts p
  join public.profiles pr on pr.id=p.author_id
  left join lateral (
    select pm_src.storage_path,pm_src.media_type
    from public.post_media pm_src
    where pm_src.post_id=p.id
    order by pm_src.position
    limit 1
  ) pm on true
  where lower(trim(coalesce(p_tag,'')))=any(
      select lower(trim(tag)) from unnest(coalesce(p.hashtags,'{}'::text[])) as tag
    )
    and p.visibility='public'
    and p.is_removed=false
    and pr.is_private=false
    and pr.account_status='active'
    and not public.veyra_is_blocked(auth.uid(),p.author_id)
  order by p.created_at desc;
end;
$$;
revoke all on function public.get_veyra_posts_by_hashtag(text) from public;
grant execute on function public.get_veyra_posts_by_hashtag(text) to authenticated;
