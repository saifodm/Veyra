import { useEffect, useState } from 'react'
import { Plus, TrendingUp, ChevronUp, ChevronDown, Users, Activity } from 'lucide-react'
import { Link } from 'react-router-dom'
import { stories, posts } from '../data/demo'
import PostCard from '../components/PostCard'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export default function Home() {
 const {user}=useAuth()
 const [layout,setLayout]=useState({trending:true,suggestions:true,activity:true})
 const [order,setOrder]=useState(['trending','suggestions','activity'])
 const [trending,setTrending]=useState([])
 const [online,setOnline]=useState([])
 useEffect(()=>{let active=true;(async()=>{const [{data:prefs},{data:tags}]=await Promise.all([supabase.from('veyra_user_preferences').select('home_layout').eq('user_id',user.id).maybeSingle(),supabase.rpc('get_veyra_trending_now')]);if(!active)return;if(prefs?.home_layout){setLayout(prefs.home_layout);const keys=Object.keys(prefs.home_layout);setOrder(current=>[...keys.filter(k=>current.includes(k)),...current.filter(k=>!keys.includes(k))])}setTrending(tags||[]);const {data:presence}=await supabase.from('veyra_presence').select('user_id,is_online,last_seen').eq('is_online',true).limit(8);if(active)setOnline(presence||[])})();const timer=setInterval(async()=>{const {data}=await supabase.rpc('get_veyra_trending_now');if(active)setTrending(data||[])},60000);return()=>{active=false;clearInterval(timer)}},[user.id])
 async function toggle(key,value){const next={...layout,[key]:value};setLayout(next);await supabase.from('veyra_user_preferences').upsert({user_id:user.id,home_layout:next,updated_at:new Date().toISOString()})}
 function move(key,direction){const index=order.indexOf(key),next=[...order],target=index+direction;if(target<0||target>=next.length)return;[next[index],next[target]]=[next[target],next[index]];setOrder(next);supabase.from('veyra_user_preferences').upsert({user_id:user.id,home_layout:{...layout,_order:next},updated_at:new Date().toISOString()})}
 return <div className="feed-column">
  <section className="stories-card">{stories.map(story=><button className="story" key={story.name} type="button"><span className={`story-ring ${story.own?'own-story':''}`}><img src={story.avatar} alt="" loading="lazy"/>{story.own&&<i><Plus size={13}/></i>}</span><span>{story.name}</span></button>)}</section>
  <div className="feed-title"><div><span className="eyebrow">YOUR COMMUNITY</span><h1>Good morning.</h1><p>A little inspiration from people you follow.</p></div></div>
  {order.map((key,index)=>layout[key]!==false&&<section className="home-widget" key={key}><div className="home-widget-heading"><div>{key==='trending'?<TrendingUp size={17}/>:key==='suggestions'?<Users size={17}/>:<Activity size={17}/>}<strong>{key==='trending'?'Trending Now':key==='suggestions'?'People to discover':'Community activity'}</strong></div><span><button onClick={()=>move(key,-1)} aria-label="Move section up"><ChevronUp size={15}/></button><button onClick={()=>move(key,1)} aria-label="Move section down"><ChevronDown size={15}/></button></span></div>{key==='trending'?<div className="home-trending">{trending.length?trending.slice(0,6).map(tag=><Link key={tag.tag} to={'/explore?tag='+encodeURIComponent(tag.tag)}><strong>#{tag.tag}</strong><small>{tag.usage_count} posts · {tag.creator_count} creators</small></Link>):<small>Trending topics will appear as the community posts.</small>}</div>:key==='suggestions'?<p>Discover creators and new communities on <Link to="/explore">Explore</Link>.</p>:<p>{online.length} accounts currently appear online. <Link to="/messages">Open your messages</Link>.</p>}</section>)}
  <div className="home-customize"><span>Personalize your homepage</span>{Object.entries({trending:'Trending',suggestions:'Suggestions',activity:'Activity'}).map(([key,label])=><label key={key}><input type="checkbox" checked={layout[key]!==false} onChange={e=>toggle(key,e.target.checked)}/>{label}</label>)}</div>
  {posts.map(post=><PostCard key={post.id} post={post}/>)}
 </div>
}
