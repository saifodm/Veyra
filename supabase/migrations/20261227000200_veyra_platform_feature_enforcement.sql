-- Enforce staff platform switches on the database write paths.
create or replace function public.get_veyra_public_platform_state()
returns table(setting_key text,setting_value jsonb)
language sql
stable
security definer
set search_path = public
as $veyra_public_state$
  select s.setting_key,s.setting_value
  from public.veyra_platform_settings s;
$veyra_public_state$;

create or replace function public.veyra_assert_feature_enabled(p_key text,p_feature_label text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $veyra_assert_feature$
declare
  v_role text;
  v_enabled boolean;
  v_maintenance boolean;
begin
  select coalesce(p.role::text,'user') into v_role
  from public.profiles p where p.id=auth.uid();
  v_role:=coalesce(v_role,'user');

  select coalesce((setting_value #>> '{}')::boolean,true)
  into v_maintenance
  from public.veyra_platform_settings where setting_key='maintenance_mode';
  v_maintenance:=coalesce(v_maintenance,false);

  if v_maintenance and v_role not in ('owner','admin','moderator') then
    raise exception 'Veyra is temporarily in maintenance mode. Please try again later.';
  end if;

  if v_role in ('owner','admin','moderator') then return; end if;

  select coalesce((setting_value #>> '{}')::boolean,true)
  into v_enabled
  from public.veyra_platform_settings where setting_key=p_key;
  if not coalesce(v_enabled,true) then
    raise exception '% are temporarily disabled by Veyra staff.',p_feature_label;
  end if;
end;
$veyra_assert_feature$;

create or replace function public.veyra_enforce_content_feature_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $veyra_content_gate$
begin
  if tg_table_name='posts' then
    perform public.veyra_assert_feature_enabled('posting_enabled','Post publishing');
  elsif tg_table_name='stories' then
    perform public.veyra_assert_feature_enabled('stories_enabled','Stories');
  elsif tg_table_name='messages' then
    perform public.veyra_assert_feature_enabled('messaging_enabled','Direct messaging');
  end if;
  return new;
end;
$veyra_content_gate$;

drop trigger if exists veyra_posts_feature_gate on public.posts;
create trigger veyra_posts_feature_gate before insert on public.posts
for each row execute function public.veyra_enforce_content_feature_gate();

drop trigger if exists veyra_stories_feature_gate on public.stories;
create trigger veyra_stories_feature_gate before insert on public.stories
for each row execute function public.veyra_enforce_content_feature_gate();

drop trigger if exists veyra_messages_feature_gate on public.messages;
create trigger veyra_messages_feature_gate before insert on public.messages
for each row execute function public.veyra_enforce_content_feature_gate();

create or replace function public.veyra_enforce_upload_feature_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $veyra_upload_gate$
begin
  if new.bucket_id in ('post-media','story-media','veyra-messages','profile-media','avatars','community-icons') then
    perform public.veyra_assert_feature_enabled('uploads_enabled','Media uploads');
  end if;
  return new;
end;
$veyra_upload_gate$;

drop trigger if exists veyra_storage_upload_feature_gate on storage.objects;
create trigger veyra_storage_upload_feature_gate before insert on storage.objects
for each row execute function public.veyra_enforce_upload_feature_gate();

grant execute on function public.get_veyra_public_platform_state() to authenticated;
grant execute on function public.veyra_assert_feature_enabled(text,text) to authenticated;
