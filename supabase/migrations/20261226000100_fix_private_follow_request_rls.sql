-- Allow authenticated users to create pending follow requests for private profiles.
-- Keep accepted follows restricted to public profiles; private requests must be accepted
-- by the profile owner before access is granted.

drop policy if exists "Users request or follow public accounts" on public.follows;
drop policy if exists "Users create pending follow requests" on public.follows;
drop policy if exists "Users follow public accounts" on public.follows;

create policy "Users create pending follow requests"
on public.follows
for insert
to authenticated
with check (
  auth.uid() = follower_id
  and follower_id <> followed_id
  and status = 'pending'
);

create or replace function public.veyra_is_public_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_profile_id
      and p.is_private = false
      and p.account_status = 'active'
  );
$$;

revoke all on function public.veyra_is_public_profile(uuid) from public;
grant execute on function public.veyra_is_public_profile(uuid) to authenticated;

create policy "Users follow public accounts"
on public.follows
for insert
to authenticated
with check (
  auth.uid() = follower_id
  and follower_id <> followed_id
  and status = 'accepted'
  and public.veyra_is_public_profile(followed_id)
);
