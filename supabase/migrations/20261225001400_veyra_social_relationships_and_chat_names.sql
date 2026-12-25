-- Instagram-style follow states and conversation participant details.
drop function if exists public.list_veyra_notifications();
create function public.list_veyra_notifications()
returns table(
 id uuid,user_id uuid,actor_id uuid,type text,entity_id uuid,message text,is_read boolean,created_at timestamptz,
 actor_username text,actor_display_name text,actor_avatar_url text,actor_is_private boolean,
 viewer_follows_actor boolean,follow_status text,viewer_follow_status text
)
language sql stable security definer set search_path=public
as $$
 select n.id,n.user_id,coalesce(n.actor_id,n.entity_id),n.type,n.entity_id,n.message,n.is_read,n.created_at,
 p.username,p.display_name,p.avatar_url,p.is_private,
 exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id and f.status='accepted'),
 (select f.status from public.follows f where f.follower_id=p.id and f.followed_id=auth.uid()),
 (select f.status from public.follows f where f.follower_id=auth.uid() and f.followed_id=p.id)
 from public.veyra_notifications n
 left join public.profiles p on p.id=coalesce(n.actor_id,n.entity_id)
 where n.user_id=auth.uid() order by n.created_at desc limit 100;
$$;
revoke all on function public.list_veyra_notifications() from public;
grant execute on function public.list_veyra_notifications() to authenticated;

drop function if exists public.list_veyra_conversations();
create function public.list_veyra_conversations()
returns table(
 conversation_id uuid,updated_at timestamptz,last_message text,last_sender uuid,unread_count bigint,
 other_user_id uuid,other_username text,other_display_name text,other_avatar_url text
)
language sql stable security definer set search_path=public
as $$
 select c.id,coalesce(max(m.created_at),c.created_at),
 (array_agg(m.body order by m.created_at desc) filter(where m.id is not null))[1],
 (array_agg(m.sender_id order by m.created_at desc) filter(where m.id is not null))[1],
 (select count(*) from public.messages unread where unread.conversation_id=c.id and unread.sender_id<>auth.uid() and unread.read_at is null),
 peer.id,peer.username,peer.display_name,peer.avatar_url
 from public.conversations c
 join public.conversation_members mine on mine.conversation_id=c.id and mine.user_id=auth.uid()
 join public.conversation_members theirs on theirs.conversation_id=c.id and theirs.user_id<>auth.uid()
 join public.profiles peer on peer.id=theirs.user_id
 left join public.messages m on m.conversation_id=c.id
 group by c.id,c.created_at,peer.id,peer.username,peer.display_name,peer.avatar_url
 order by coalesce(max(m.created_at),c.created_at) desc;
$$;
revoke all on function public.list_veyra_conversations() from public;
grant execute on function public.list_veyra_conversations() to authenticated;
