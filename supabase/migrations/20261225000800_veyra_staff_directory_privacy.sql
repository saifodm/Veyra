-- Restrict account-directory details according to staff role.
-- Moderators can review public account identifiers and roles, but not email addresses.
create or replace function public.list_veyra_users(p_search text default '', p_limit integer default 100)
returns table(id uuid, username text, display_name text, role text, created_at timestamptz, email text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor_role text;
  search_term text := coalesce(p_search, '');
begin
  select p.role into actor_role
  from public.profiles p
  where p.id = auth.uid();

  if actor_role is null or actor_role not in ('owner', 'admin', 'moderator') then
    raise exception 'Staff access required';
  end if;

  return query
    select
      p.id,
      p.username,
      p.display_name,
      p.role,
      p.created_at,
      case when actor_role in ('owner', 'admin') then u.email::text else null::text end
    from public.profiles p
    join auth.users u on u.id = p.id
    where (
      p.username ilike '%' || search_term || '%'
      or coalesce(p.display_name, '') ilike '%' || search_term || '%'
      or (actor_role in ('owner', 'admin') and u.email ilike '%' || search_term || '%')
    )
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$$;

revoke all on function public.list_veyra_users(text, integer) from public;
grant execute on function public.list_veyra_users(text, integer) to authenticated;
