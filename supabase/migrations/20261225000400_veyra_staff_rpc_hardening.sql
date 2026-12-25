-- Tighten staff RPC authorization and keep subscription role reserved for billing integration.
create or replace function public.set_veyra_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role text;
  target_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select role into actor_role from public.profiles where id = auth.uid();
  if actor_role is null or actor_role not in ('owner', 'admin') then
    raise exception 'Only the Owner or an Admin can manage roles';
  end if;

  -- subscribed_member is reserved for the future subscription/billing workflow.
  if p_role not in ('admin', 'moderator', 'user') then
    raise exception 'Invalid or reserved role';
  end if;

  select role into target_role from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found'; end if;
  if target_role = 'owner' then raise exception 'The Owner account cannot be changed'; end if;

  if actor_role = 'admin' and (p_role = 'admin' or target_role = 'admin') then
    raise exception 'Only the Owner can appoint or remove Admins';
  end if;

  update public.profiles set role = p_role, updated_at = now() where id = p_user_id;
end;
$$;

create or replace function public.get_veyra_role_counts()
returns table(role text, total bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare actor_role text;
begin
  select p.role into actor_role from public.profiles p where p.id = auth.uid();
  if actor_role is null or actor_role not in ('owner','admin','moderator') then
    raise exception 'Staff access required';
  end if;
  return query select p.role, count(*)::bigint from public.profiles p group by p.role order by p.role;
end;
$$;

create or replace function public.list_veyra_users(p_search text default '', p_limit integer default 100)
returns table(id uuid, username text, display_name text, role text, created_at timestamptz, email text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare actor_role text;
begin
  select p.role into actor_role from public.profiles p where p.id = auth.uid();
  if actor_role is null or actor_role not in ('owner','admin','moderator') then
    raise exception 'Staff access required';
  end if;
  return query
    select p.id, p.username, p.display_name, p.role, p.created_at, u.email::text
    from public.profiles p join auth.users u on u.id = p.id
    where coalesce(p_search,'') = ''
       or p.username ilike '%' || p_search || '%'
       or p.display_name ilike '%' || p_search || '%'
       or u.email ilike '%' || p_search || '%'
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit,100), 200));
end;
$$;

revoke all on function public.set_veyra_user_role(uuid, text) from public;
revoke all on function public.get_veyra_role_counts() from public;
revoke all on function public.list_veyra_users(text, integer) from public;
grant execute on function public.set_veyra_user_role(uuid, text) to authenticated;
grant execute on function public.get_veyra_role_counts() to authenticated;
grant execute on function public.list_veyra_users(text, integer) to authenticated;
