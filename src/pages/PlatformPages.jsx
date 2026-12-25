import { useEffect, useState } from 'react'
import { Search, Compass, Hash, Bell, MessageCircle, Send, Check, Settings, Shield, Megaphone, RefreshCw, UserRound, Image as ImageIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

function PageShell({ eyebrow, title, description, children }) {
  return <section className="platform-page"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="platform-subtitle">{description}</p>{children}</section>
}

export function SearchPage() {
  const [query,setQuery]=useState('')
  const [results,setResults]=useState([])
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  async function search(event){event?.preventDefault();if(query.trim().length<2){setResults([]);return}setLoading(true);setError('');const {data,error:e}=await supabase.rpc('search_veyra',{p_query:query.trim()});if(e)setError(e.message);else setResults(data||[]);setLoading(false)}
  return <PageShell eyebrow="DISCOVER VEYRA" title="Search" description="Find people, posts and hashtags across Veyra."><form className="platform-search-form" onSubmit={search}><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search usernames, posts or #hashtags"/><button>Search</button></form>{error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Searching…</p>:<div className="platform-results">{results.map(item=><Link className="platform-result" key={item.result_type+item.id} to={item.result_type==='user'?'/profile/'+item.subtitle.slice(1):item.result_type==='hashtag'?'/explore?tag='+encodeURIComponent(item.title.slice(1)):'/explore'}><span className="platform-result-avatar">{item.avatar_url?<img src={item.avatar_url} alt=""/>:item.result_type==='hashtag'?<Hash/>:<Search/>}</span><span><strong>{item.title}</strong><small>{item.result_type==='user'?'Profile':item.result_type==='hashtag'?'Trending hashtag · '+item.subtitle+' uses':'Post · '+item.subtitle}</small></span><span className="platform-result-type">{item.result_type}</span></Link>)}</div>}</PageShell>
}

export function ExplorePage() {
  const [posts,setPosts]=useState([])
  const [tags,setTags]=useState([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  useEffect(()=>{let active=true;Promise.all([supabase.rpc('get_veyra_explore'),supabase.rpc('get_veyra_trending_hashtags')]).then(([p,t])=>{if(!active)return;if(p.error)setError(p.error.message);else setPosts(p.data||[]);if(!t.error)setTags(t.data||[]);setLoading(false)});return()=>{active=false}},[])
  return <PageShell eyebrow="YOUR NEXT DISCOVERY" title="Explore" description="Public posts and topics from the Veyra community.">{tags.length>0&&<div className="platform-tags"><h2><Hash size={17}/> Trending hashtags</h2>{tags.map(tag=><span key={tag.tag}>#{tag.tag} <small>{tag.usage_count}</small></span>)}</div>}{error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Loading Explore…</p>:posts.length===0?<p className="platform-empty">No public posts to explore yet.</p>:<div className="explore-grid">{posts.map(post=><article className="explore-card" key={post.post_id}>{post.media_path?<div className="explore-media"><ImageIcon size={25}/><small>{post.media_type} media</small></div>:<div className="explore-media explore-text">{post.caption.slice(0,100)}</div>}<div><strong>@{post.username}</strong><p>{post.caption}</p><small>{new Date(post.created_at).toLocaleDateString()}</small></div></article>)}</div>}</PageShell>
}

export function NotificationsPage() {
  const [items,setItems]=useState([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  async function load(){setLoading(true);const {data,error:e}=await supabase.rpc('list_veyra_notifications');if(e)setError(e.message);else setItems(data||[]);setLoading(false)}
  useEffect(()=>{load()},[])
  async function mark(item){const {error:e}=await supabase.rpc('mark_veyra_notification_read',{p_notification_id:item.id});if(e)setError(e.message);else setItems(current=>current.map(n=>n.id===item.id?{...n,is_read:true}:n))}
  return <PageShell eyebrow="STAY IN THE LOOP" title="Notifications" description="Your recent activity and updates."><div className="platform-panel-head"><span>{items.filter(n=>!n.is_read).length} unread</span><button onClick={async()=>{await Promise.all(items.filter(n=>!n.is_read).map(n=>supabase.rpc('mark_veyra_notification_read',{p_notification_id:n.id})));load()}}>Mark all read</button></div>{error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Loading notifications…</p>:items.length===0?<p className="platform-empty">You're all caught up. New activity will appear here.</p>:<div className="platform-notifications">{items.map(item=><button className={item.is_read?'':'unread'} key={item.id} onClick={()=>mark(item)}><span className="platform-notice-icon"><Bell size={17}/></span><span><strong>{item.message}</strong><small>{new Date(item.created_at).toLocaleString()}</small></span>{!item.is_read&&<i/>}</button>)}</div>}</PageShell>
}

export function MessagesPage() {
  const {user}=useAuth()
  const [conversations,setConversations]=useState([])
  const [active,setActive]=useState('')
  const [messages,setMessages]=useState([])
  const [body,setBody]=useState('')
  const [search,setSearch]=useState('')
  const [people,setPeople]=useState([])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function loadConversations(){const {data,error:e}=await supabase.rpc('list_veyra_conversations');if(e)setError(e.message);else setConversations(data||[])}
  useEffect(()=>{loadConversations()},[])
  useEffect(()=>{if(!active)return;let channel;async function load(){const {data,error:e}=await supabase.from('messages').select('id,body,sender_id,created_at,read_at').eq('conversation_id',active).order('created_at');if(e)setError(e.message);else setMessages(data||[]);await supabase.rpc('mark_veyra_conversation_read',{p_conversation_id:active})}load();channel=supabase.channel('veyra-messages-'+active).on('postgres_changes',{event:'*',schema:'public',table:'messages',filter:'conversation_id=eq.'+active},load).subscribe();return()=>{if(channel)supabase.removeChannel(channel)}},[active])
  async function findPeople(value){setSearch(value);if(value.trim().length<2){setPeople([]);return}const {data,error:e}=await supabase.rpc('search_veyra',{p_query:value});if(e)setError(e.message);else setPeople((data||[]).filter(x=>x.result_type==='user'))}
  async function start(person){const {data,error:e}=await supabase.rpc('start_veyra_conversation',{p_other_user_id:person.id});if(e)setError(e.message);else{setActive(data);setSearch('');setPeople([]);await loadConversations()}}
  async function send(event){event.preventDefault();if(!body.trim()||!active)return;setBusy(true);const {error:e}=await supabase.from('messages').insert({conversation_id:active,sender_id:user.id,body:body.trim()});if(e)setError(e.message);else{setBody('');const {data}=await supabase.from('messages').select('id,body,sender_id,created_at,read_at').eq('conversation_id',active).order('created_at');setMessages(data||[]);loadConversations()}setBusy(false)}
  return <PageShell eyebrow="PRIVATE CONVERSATIONS" title="Messages" description="Continue a conversation or start a new one."><div className="message-layout"><aside className="message-list"><input value={search} onChange={e=>findPeople(e.target.value)} placeholder="Find someone to message"/>{people.map(person=><button key={person.id} onClick={()=>start(person)}><UserRound size={17}/>@{person.subtitle.slice(1)}</button>)}{conversations.map(c=><button className={active===c.conversation_id?'active':''} key={c.conversation_id} onClick={()=>setActive(c.conversation_id)}><MessageCircle size={17}/><span>{c.last_message||'Start chatting'}</span>{c.unread_count>0&&<b>{c.unread_count}</b>}</button>)}</aside><section className="message-thread">{active?<><div className="message-thread-body">{messages.map(m=><div key={m.id} className={'message-bubble '+(m.sender_id===user.id?'mine':'')}>{m.body}<small>{new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}{m.sender_id===user.id&&m.read_at?' · Seen':''}</small></div>)}</div><form onSubmit={send}><input value={body} onChange={e=>setBody(e.target.value)} placeholder="Write a message…"/><button disabled={busy||!body.trim()}><Send size={17}/></button></form></>:<div className="platform-empty"><MessageCircle size={25}/><strong>Select a conversation</strong><small>Search for an account to start messaging.</small></div>}</section></div>{error&&<p className="platform-error">{error}</p>}</PageShell>
}

export function SettingsPage() {
  const {role}=useAuth()
  const [values,setValues]=useState({maintenance_mode:false,registration_enabled:true,max_upload_mb:20,announcement:''})
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState('')
  const [error,setError]=useState('')
  const canEdit = role === 'owner' || role === 'admin'
  const staff=['owner','admin','moderator'].includes(role)
  useEffect(()=>{if(!staff)return;supabase.from('veyra_platform_settings').select('key,value').then(({data,error:e})=>{if(e)setError(e.message);else{const next={...values};(data||[]).forEach(x=>{next[x.key]=x.value});setValues(next)}setLoading(false)})},[])
  async function save(key,value){setSaving(key);const {error:e}=await supabase.rpc('set_veyra_platform_setting',{p_key:key,p_value:value});if(e)setError(e.message);setSaving('')}
  if(!staff)return <PageShell eyebrow="YOUR VEYRA" title="Settings" description="Account and privacy settings are available from your profile."><p className="platform-empty">Personal settings are managed in your profile editor.</p></PageShell>
  return <PageShell eyebrow="PLATFORM CONTROL" title="Platform settings" description="Manage global availability and platform-wide defaults.">{error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Loading settings…</p>:<div className="platform-settings"><label><span><strong>Registration enabled</strong><small>Allow new accounts to sign up.</small></span><input type="checkbox" checked={!!values.registration_enabled} onChange={e=>setValues(v=>({...v,registration_enabled:e.target.checked}))}/><button disabled={!!saving||!canEdit} onClick={()=>save('registration_enabled',values.registration_enabled)}>Save</button></label><label><span><strong>Maintenance mode</strong><small>Owner-only control. Switch off public access during maintenance.</small></span><input type="checkbox" checked={!!values.maintenance_mode} disabled={role!=='owner'} onChange={e=>setValues(v=>({...v,maintenance_mode:e.target.checked}))}/><button disabled={!!saving||role!=='owner'} onClick={()=>save('maintenance_mode',values.maintenance_mode)}>Save</button></label><label><span><strong>Maximum upload size (MB)</strong><small>Platform upload default.</small></span><input type="number" min="1" max="100" value={values.max_upload_mb} onChange={e=>setValues(v=>({...v,max_upload_mb:Number(e.target.value)}))}/><button disabled={!!saving||!canEdit} onClick={()=>save('max_upload_mb',values.max_upload_mb)}>Save</button></label><label className="announcement-setting"><span><strong>Platform announcement</strong><small>Message for the Veyra community.</small></span><textarea value={values.announcement||''} onChange={e=>setValues(v=>({...v,announcement:e.target.value}))}/><button disabled={!!saving||!canEdit} onClick={()=>save('announcement',values.announcement)}>Save announcement</button></label></div>}</PageShell>
}
