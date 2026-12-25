-- Staff directory and overview RPCs. These functions expose account data only to staff.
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
  if actor_role not in ('owner','admin','moderator') then
    raise exception 'Staff access required';
  end if;
  return query
    select p.role, count(*)::bigint
    from public.profiles p
    group by p.role
    order by p.role;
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
  if actor_role not in ('owner','admin','moderator') then
    raise exception 'Staff access required';
  end if;
  return query
    select p.id, p.username, p.display_name, p.role, p.created_at, u.email::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where coalesce(p_search,'') = ''
       or p.username ilike '%' || p_search || '%'
       or p.display_name ilike '%' || p_search || '%'
       or u.email ilike '%' || p_search || '%'
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit,100), 200));
end;
$$;

revoke all on function public.get_veyra_role_counts() from public;
revoke all on function public.list_veyra_users(text, integer) from public;
grant execute on function public.get_veyra_role_counts() to authenticated;
grant execute on function public.list_veyra_users(text, integer) to authenticated;
