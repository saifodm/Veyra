-- Veyra Staff Control Center
-- Adds staff-managed announcements, Owner-only platform switches, health metrics and an additional audit stream.

create table if not exists public.veyra_staff_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  body text not null check (char_length(body) between 1 and 1200),
  severity text not null default 'info' check (severity in ('info','success','warning','critical')),
  is_published boolean not null default false,
  ends_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reuse the existing Veyra settings table (key/value schema) without replacing existing settings.
alter table public.veyra_platform_settings
  add column if not exists label text,
  add column if not exists description text;

update public.veyra_platform_settings
set label = coalesce(label, initcap(replace(key, '_', ' '))),
    description = coalesce(description, 'Platform setting managed by Veyra staff.')
where label is null or description is null;

alter table public.veyra_platform_settings
  alter column label set not null,
  alter column description set not null;

create table if not exists public.veyra_staff_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists veyra_staff_announcements_active_idx
  on public.veyra_staff_announcements (is_published, created_at desc);
create index if not exists veyra_staff_audit_events_created_idx
  on public.veyra_staff_audit_events (created_at desc);

alter table public.veyra_staff_announcements enable row level security;
alter table public.veyra_platform_settings enable row level security;
alter table public.veyra_staff_audit_events enable row level security;

drop policy if exists "Published Veyra announcements are readable" on public.veyra_staff_announcements;
create policy "Published Veyra announcements are readable"
on public.veyra_staff_announcements for select to authenticated
using (is_published = true and (ends_at is null or ends_at > now()));

insert into public.veyra_platform_settings (key, value, label, description)
values
 ('maintenance_mode','false'::jsonb,'Maintenance mode','Show a maintenance notice and prepare the platform for restricted access.'),
 ('registrations_enabled','true'::jsonb,'New registrations','Allow new users to create Veyra accounts.'),
 ('posting_enabled','true'::jsonb,'New posts','Allow members to publish new posts and reels.'),
 ('stories_enabled','true'::jsonb,'Stories','Allow members to publish stories.'),
 ('messaging_enabled','true'::jsonb,'Direct messages','Allow members to send direct messages.'),
 ('uploads_enabled','true'::jsonb,'Media uploads','Allow photo and video uploads.')
on conflict (key) do update set label=excluded.label, description=excluded.description;

create or replace function public.veyra_staff_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $veyra_role$
  select coalesce((select p.role::text from public.profiles p where p.id = auth.uid()), 'user');
$veyra_role$;

create or replace function public.list_veyra_staff_announcements()
returns table(id uuid,title text,body text,severity text,is_published boolean,ends_at timestamptz,created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $veyra_list_announcements$
begin
  if public.veyra_staff_current_role() not in ('owner','admin') then
    raise exception 'Owner or Admin permission required';
  end if;
  return query
    select a.id,a.title,a.body,a.severity,a.is_published,a.ends_at,a.created_at
    from public.veyra_staff_announcements a
    order by a.created_at desc
    limit 100;
end;
$veyra_list_announcements$;

create or replace function public.save_veyra_staff_announcement(
  p_id uuid,
  p_title text,
  p_body text,
  p_severity text default 'info',
  p_is_published boolean default true,
  p_ends_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $veyra_save_announcement$
declare v_id uuid;
begin
  if public.veyra_staff_current_role() not in ('owner','admin') then
    raise exception 'Owner or Admin permission required';
  end if;
  if nullif(btrim(p_title),'') is null or char_length(btrim(p_title)) > 100 then
    raise exception 'Title must contain between 1 and 100 characters';
  end if;
  if nullif(btrim(p_body),'') is null or char_length(btrim(p_body)) > 1200 then
    raise exception 'Message must contain between 1 and 1200 characters';
  end if;
  if p_severity not in ('info','success','warning','critical') then
    raise exception 'Invalid announcement type';
  end if;
  if p_id is null then
    insert into public.veyra_staff_announcements(title,body,severity,is_published,ends_at,created_by)
    values (btrim(p_title),btrim(p_body),p_severity,coalesce(p_is_published,false),p_ends_at,auth.uid())
    returning id into v_id;
  else
    update public.veyra_staff_announcements
    set title=btrim(p_title),body=btrim(p_body),severity=p_severity,
        is_published=coalesce(p_is_published,false),ends_at=p_ends_at,updated_at=now()
    where id=p_id returning id into v_id;
    if v_id is null then raise exception 'Announcement not found'; end if;
  end if;
  insert into public.veyra_staff_audit_events(actor_id,action,target_type,target_id,details)
  values(auth.uid(),case when p_id is null then 'announcement_created' else 'announcement_updated' end,
         'announcement',v_id::text,jsonb_build_object('title',btrim(p_title),'published',coalesce(p_is_published,false)));
  return v_id;
end;
$veyra_save_announcement$;

create or replace function public.delete_veyra_staff_announcement(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $veyra_delete_announcement$
begin
  if public.veyra_staff_current_role() not in ('owner','admin') then
    raise exception 'Owner or Admin permission required';
  end if;
  delete from public.veyra_staff_announcements where id=p_id;
  if not found then raise exception 'Announcement not found'; end if;
  insert into public.veyra_staff_audit_events(actor_id,action,target_type,target_id)
  values(auth.uid(),'announcement_deleted','announcement',p_id::text);
end;
$veyra_delete_announcement$;

create or replace function public.get_veyra_platform_settings()
returns table(setting_key text,setting_value jsonb,label text,description text,updated_at timestamptz)
language plpgsql
security definer
set search_path = public
as $veyra_get_settings$
begin
  if public.veyra_staff_current_role() <> 'owner' then
    raise exception 'Owner permission required';
  end if;
  return query select s.key,s.value,s.label,s.description,s.updated_at
  from public.veyra_platform_settings s order by s.label;
end;
$veyra_get_settings$;

create or replace function public.set_veyra_platform_setting(p_key text,p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $veyra_set_setting$
declare v_old jsonb;
begin
  if public.veyra_staff_current_role() <> 'owner' then
    raise exception 'Owner permission required';
  end if;
  if jsonb_typeof(p_value) <> 'boolean' then
    raise exception 'Platform switches must be boolean';
  end if;
  select value into v_old from public.veyra_platform_settings where key=p_key;
  if not found then raise exception 'Unknown platform setting'; end if;
  update public.veyra_platform_settings
    set setting_value=p_value,updated_by=auth.uid(),updated_at=now()
    where setting_key=p_key;
  insert into public.veyra_staff_audit_events(actor_id,action,target_type,target_id,details)
  values(auth.uid(),'platform_setting_changed','platform_setting',p_key,
         jsonb_build_object('previous',v_old,'next',p_value));
end;
$veyra_set_setting$;

create or replace function public.get_veyra_system_health()
returns table(metric text,total bigint,status text)
language plpgsql
security definer
set search_path = public
as $veyra_system_health$
begin
  if public.veyra_staff_current_role() not in ('owner','admin','moderator') then
    raise exception 'Staff permission required';
  end if;
  return query
    select 'registered_accounts'::text,count(*)::bigint,'Database count'::text from public.profiles
    union all
    select 'posts_and_reels'::text,count(*)::bigint,'Database count'::text from public.posts
    union all
    select 'stories'::text,count(*)::bigint,'Database count'::text from public.stories
    union all
    select 'messages'::text,count(*)::bigint,'Database count'::text from public.messages
    union all
    select 'storage_objects'::text,count(*)::bigint,'Storage object count'::text from storage.objects;
end;
$veyra_system_health$;

create or replace function public.list_veyra_staff_audit_events()
returns table(id uuid,action text,actor_username text,target_type text,target_id text,details jsonb,created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $veyra_list_audit_events$
begin
  if public.veyra_staff_current_role() not in ('owner','admin','moderator') then
    raise exception 'Staff permission required';
  end if;
  return query
    select e.id,e.action,p.username,e.target_type,e.target_id,e.details,e.created_at
    from public.veyra_staff_audit_events e
    left join public.profiles p on p.id=e.actor_id
    order by e.created_at desc limit 250;
end;
$veyra_list_audit_events$;

grant execute on function public.veyra_staff_current_role() to authenticated;
grant execute on function public.list_veyra_staff_announcements() to authenticated;
grant execute on function public.save_veyra_staff_announcement(uuid,text,text,text,boolean,timestamptz) to authenticated;
grant execute on function public.delete_veyra_staff_announcement(uuid) to authenticated;
grant execute on function public.get_veyra_platform_settings() to authenticated;
grant execute on function public.set_veyra_platform_setting(text,jsonb) to authenticated;
grant execute on function public.get_veyra_system_health() to authenticated;
grant execute on function public.list_veyra_staff_audit_events() to authenticated;
