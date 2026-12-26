-- Veyra 2.1: searchable private profiles, reliable follow requests and Instagram-style first-message requests.
-- Private accounts remain discoverable; their posts remain protected by the existing posts RLS policy.
drop policy if exists "Profiles are readable according to privacy" on public.profiles;
create policy "Active profiles are discoverable" on public.profiles
for select to authenticated
using (id = auth.uid() or account_status = 'active');

create or replace function public.request_veyra_follow(p_followed_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare target_private boolean; current_status text;
begin
  if auth.uid() is null or p_followed_id = auth.uid() then
    raise exception 'Choose another account';
  end if;
  select is_private into target_private
  from public.profiles
  where id = p_followed_id and account_status = 'active';
  if not found then raise exception 'Account unavailable'; end if;

  select status into current_status
  from public.follows
  where follower_id = auth.uid() and followed_id = p_followed_id;

  if current_status is not null then return current_status; end if;

  insert into public.follows(follower_id, followed_id, status)
  values(auth.uid(), p_followed_id, case when target_private then 'pending' else 'accepted' end)
  on conflict(follower_id, followed_id) do update
    set status = excluded.status
  returning status into current_status;

  return current_status;
end;
$$;
revoke all on function public.request_veyra_follow(uuid) from public;
grant execute on function public.request_veyra_follow(uuid) to authenticated;

-- Search private and public account headers without exposing private posts.
create or replace function public.search_veyra_people(p_query text)
returns table(id uuid, username text, display_name text, avatar_url text, is_private boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_url, p.is_private
  from public.profiles p
  where p.id <> auth.uid()
    and p.account_status = 'active'
    and char_length(trim(coalesce(p_query,''))) >= 2
    and (p.username ilike '%' || trim(p_query) || '%'
      or coalesce(p.display_name,'') ilike '%' || trim(p_query) || '%')
  order by coalesce(p.display_name,p.username)
  limit 30;
$$;
revoke all on function public.search_veyra_people(text) from public;
grant execute on function public.search_veyra_people(text) to authenticated;
