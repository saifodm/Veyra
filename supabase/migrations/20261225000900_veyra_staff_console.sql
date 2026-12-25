-- Veyra staff console: account details, reports, activity metrics and audit trail.
create table if not exists public.veyra_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  post_id uuid references public.posts(id) on delete set null,
  comment_id uuid references public.comments(id) on delete set null,
  reason text not null check (char_length(reason) between 2 and 80),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists veyra_reports_status_created_idx on public.veyra_reports(status, created_at desc);
alter table public.veyra_reports enable row level security;
drop policy if exists "Staff read Veyra reports" on public.veyra_reports;
create policy "Staff read Veyra reports" on public.veyra_reports for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin','moderator'))
);

create table if not exists public.veyra_staff_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists veyra_staff_audit_created_idx on public.veyra_staff_audit(created_at desc);
alter table public.veyra_staff_audit enable row level security;
drop policy if exists "Staff read audit log" on public.veyra_staff_audit;
create policy "Staff read audit log" on public.veyra_staff_audit for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin','moderator'))
);

create or replace function public.audit_veyra_role_change()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if old.role is distinct from new.role then
    insert into public.veyra_staff_audit(actor_id, action, target_user_id, metadata)
    values (auth.uid(), 'role_changed', new.id, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return new;
end;
$$;
drop trigger if exists veyra_role_change_audit on public.profiles;
create trigger veyra_role_change_audit after update of role on public.profiles
for each row execute function public.audit_veyra_role_change();

drop function if exists public.list_veyra_users(text, integer);
create function public.list_veyra_users(p_search text default '', p_limit integer default 100)
returns table(id uuid, username text, display_name text, role text, created_at timestamptz, email text, avatar_url text)
language plpgsql stable security definer set search_path = public
as $$
declare actor_role text; search_term text := coalesce(p_search, '');
begin
  select p.role into actor_role from public.profiles p where p.id = auth.uid();
  if actor_role is null or actor_role not in ('owner','admin','moderator') then raise exception 'Staff access required'; end if;
  return query
    select p.id,p.username,p.display_name,p.role,p.created_at,
      case when actor_role in ('owner','admin') then u.email::text else null::text end,
      p.avatar_url
    from public.profiles p join auth.users u on u.id=p.id
    where p.username ilike '%'||search_term||'%'
      or coalesce(p.display_name,'') ilike '%'||search_term||'%'
      or (actor_role in ('owner','admin') and u.email ilike '%'||search_term||'%')
    order by p.created_at desc limit greatest(1,least(coalesce(p_limit,100),200));
end;
$$;

create or replace function public.get_veyra_staff_user(p_user_id uuid)
returns table(id uuid,username text,display_name text,role text,created_at timestamptz,avatar_url text,bio text,website text,location text,post_count bigint,follower_count bigint,following_count bigint)
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
  return query select p.id,p.username,p.display_name,p.role,p.created_at,p.avatar_url,p.bio,p.website,p.location,
    (select count(*) from public.posts x where x.author_id=p.id),
    (select count(*) from public.follows f where f.followed_id=p.id and f.status='accepted'),
    (select count(*) from public.follows f where f.follower_id=p.id and f.status='accepted')
  from public.profiles p where p.id=p_user_id;
end;
$$;

create or replace function public.get_veyra_staff_user_posts(p_user_id uuid)
returns table(id uuid,caption text,created_at timestamptz,visibility text)
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
  return query select p.id,p.caption,p.created_at,p.visibility from public.posts p where p.author_id=p_user_id order by p.created_at desc limit 10;
end;
$$;

create or replace function public.get_veyra_staff_activity()
returns table(metric text,total bigint,last_7_days bigint)
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
  return query
    select 'Registrations'::text,count(*)::bigint,count(*) filter(where created_at>=now()-interval '7 days')::bigint from public.profiles
    union all select 'Posts',count(*)::bigint,count(*) filter(where created_at>=now()-interval '7 days')::bigint from public.posts
    union all select 'Likes',count(*)::bigint,count(*) filter(where created_at>=now()-interval '7 days')::bigint from public.likes
    union all select 'Comments',count(*)::bigint,count(*) filter(where created_at>=now()-interval '7 days')::bigint from public.comments;
end;
$$;

create or replace function public.list_veyra_staff_reports(p_status text default 'open')
returns table(id uuid,reason text,details text,status text,created_at timestamptz,reporter_username text,target_username text,post_caption text,comment_body text)
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
  return query select r.id,r.reason,r.details,r.status,r.created_at,reporter.username,target.username,post.caption,comment.body
  from public.veyra_reports r
  left join public.profiles reporter on reporter.id=r.reporter_id
  left join public.profiles target on target.id=r.target_user_id
  left join public.posts post on post.id=r.post_id
  left join public.comments comment on comment.id=r.comment_id
  where p_status='all' or r.status=p_status order by r.created_at desc limit 100;
end;
$$;

create or replace function public.set_veyra_report_status(p_report_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public
as $$
declare actor_role text;
begin
  select role into actor_role from public.profiles where id=auth.uid();
  if actor_role is null or actor_role not in ('owner','admin','moderator') then raise exception 'Staff access required'; end if;
  if p_status not in ('open','reviewing','resolved','dismissed') then raise exception 'Invalid report status'; end if;
  update public.veyra_reports set status=p_status,reviewed_by=auth.uid(),reviewed_at=now() where id=p_report_id;
  if not found then raise exception 'Report not found'; end if;
  insert into public.veyra_staff_audit(actor_id,action,metadata) values(auth.uid(),'report_status_changed',jsonb_build_object('report_id',p_report_id,'status',p_status));
end;
$$;

revoke all on function public.get_veyra_staff_user(uuid) from public;
revoke all on function public.get_veyra_staff_user_posts(uuid) from public;
revoke all on function public.get_veyra_staff_activity() from public;
revoke all on function public.list_veyra_staff_reports(text) from public;
revoke all on function public.set_veyra_report_status(uuid,text) from public;
grant execute on function public.get_veyra_staff_user(uuid) to authenticated;
grant execute on function public.get_veyra_staff_user_posts(uuid) to authenticated;
grant execute on function public.get_veyra_staff_activity() to authenticated;
grant execute on function public.list_veyra_staff_reports(text) to authenticated;
grant execute on function public.set_veyra_report_status(uuid,text) to authenticated;


create or replace function public.list_veyra_staff_audit()
returns table(id bigint,action text,created_at timestamptz,actor_username text,target_username text,metadata jsonb)
language plpgsql stable security definer set search_path=public
as $$
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','moderator')) then raise exception 'Staff access required'; end if;
  return query select a.id,a.action,a.created_at,actor.username,target.username,a.metadata
  from public.veyra_staff_audit a
  left join public.profiles actor on actor.id=a.actor_id
  left join public.profiles target on target.id=a.target_user_id
  order by a.created_at desc limit 100;
end;
$$;
revoke all on function public.list_veyra_staff_audit() from public;
grant execute on function public.list_veyra_staff_audit() to authenticated;


-- Allow reporter profile deletion without blocking account deletion.
alter table public.veyra_reports alter column reporter_id drop not null;

create or replace function public.submit_veyra_report(
  p_reason text,
  p_details text default '',
  p_target_user_id uuid default null,
  p_post_id uuid default null,
  p_comment_id uuid default null
)
returns uuid language plpgsql security definer set search_path=public
as $$
declare report_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 2 or char_length(trim(p_reason)) > 80 then raise exception 'Choose a valid report reason'; end if;
  if char_length(coalesce(p_details,'')) > 2000 then raise exception 'Report details are too long'; end if;
  insert into public.veyra_reports(reporter_id,target_user_id,post_id,comment_id,reason,details)
  values(auth.uid(),p_target_user_id,p_post_id,p_comment_id,trim(p_reason),coalesce(p_details,''))
  returning id into report_id;
  return report_id;
end;
$$;
revoke all on function public.submit_veyra_report(text,text,uuid,uuid,uuid) from public;
grant execute on function public.submit_veyra_report(text,text,uuid,uuid,uuid) to authenticated;
