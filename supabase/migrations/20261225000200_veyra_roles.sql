-- Veyra account roles: owner, admin, moderator, user, subscribed_member.
-- Role changes are only possible through the trusted role-management RPC or SQL/service role.
alter table public.profiles
  add column if not exists role text not null default 'user';

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'moderator', 'user', 'subscribed_member'));

create unique index if not exists profiles_single_owner_idx
  on public.profiles ((role))
  where role = 'owner';

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;

  if tg_op = 'INSERT' and new.role <> 'user' then
    raise exception 'New accounts must start with the user role';
  end if;

  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    raise exception 'You are not allowed to change account roles';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_role_trigger on public.profiles;
create trigger protect_profile_role_trigger
before insert or update of role on public.profiles
for each row execute function public.protect_profile_role();

-- Admins can manage ordinary roles; only the Owner can appoint or remove admins.
-- The Owner role itself can never be assigned through this function.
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

  select role into actor_role
  from public.profiles
  where id = auth.uid();

  if actor_role not in ('owner', 'admin') then
    raise exception 'Only the Owner or an Admin can manage roles';
  end if;

  if p_role not in ('admin', 'moderator', 'user', 'subscribed_member') then
    raise exception 'Invalid or reserved role';
  end if;

  select role into target_role
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'User not found';
  end if;

  if target_role = 'owner' then
    raise exception 'The Owner account cannot be changed';
  end if;

  if actor_role = 'admin' and (p_role = 'admin' or target_role = 'admin') then
    raise exception 'Only the Owner can appoint or remove Admins';
  end if;

  update public.profiles
  set role = p_role, updated_at = now()
  where id = p_user_id;
end;
$$;

revoke all on function public.set_veyra_user_role(uuid, text) from public;
grant execute on function public.set_veyra_user_role(uuid, text) to authenticated;

-- Helper for future policies and admin screens.
create or replace function public.veyra_has_staff_role()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('owner', 'admin', 'moderator')
  );
$$;

revoke all on function public.veyra_has_staff_role() from public;
grant execute on function public.veyra_has_staff_role() to authenticated;
