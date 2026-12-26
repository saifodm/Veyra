-- Delete a post and all database rows referencing it, bypassing nested RLS
-- only after verifying the caller owns the post.
create or replace function public.delete_veyra_post(p_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select author_id into owner_id
  from public.posts
  where id = p_post_id
  for update;

  if owner_id is null then
    return false;
  end if;

  if owner_id <> auth.uid() then
    raise exception 'You can only delete your own posts';
  end if;

  delete from public.posts
  where id = p_post_id and author_id = auth.uid();

  return found;
end;
$$;

revoke all on function public.delete_veyra_post(uuid) from public;
grant execute on function public.delete_veyra_post(uuid) to authenticated;
