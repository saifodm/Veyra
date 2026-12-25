import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Flame } from 'lucide-react'
import { suggestions } from '../data/demo'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

export default function RightRail() {
  const { user } = useAuth()
  const [trends,setTrends]=useState([])
  useEffect(()=>{let alive=true;const load=async()=>{const {data}=await supabase.rpc('get_veyra_trending_now');if(alive)setTrends((data||[]).slice(0,5))};load();const timer=setInterval(load,60000);return()=>{alive=false;clearInterval(timer)}},[])
  const displayName = user?.user_metadata?.display_name || user?.user_metadata?.username || user?.email?.split('@')[0] || 'Your account'
  const username = user?.user_metadata?.username ? '@' + user.user_metadata.username : (user?.email || 'Your Veyra account')
  const avatar = user?.user_metadata?.avatar_url
  return <aside className="right-rail">
    <div className="my-account">
      {avatar ? <img src={avatar} alt="" /> : <span className="account-avatar"><span>{displayName.slice(0, 1).toUpperCase()}</span></span>}
      <div><strong>{displayName}</strong><small>{username}</small></div><span className="text-button">You</span>
    </div>
    <section className="right-trending-card">
      <div className="right-trending-heading"><span><Flame size={18} fill="currentColor"/> Trending Topics</span><Link to="/trending">See all ›</Link></div>
      {trends.length?trends.map((tag,i)=><Link className="right-trending-item" key={tag.tag} to={'/explore?tag='+encodeURIComponent(tag.tag)}><span className={'right-trending-thumb trend-thumb-'+(i%4)}><b>#{tag.tag?.slice(0,1)}</b></span><span><strong>#{tag.tag}</strong><small>{tag.usage_count} posts</small></span></Link>):<p className="right-trending-empty">Topics will appear as people post and use hashtags.</p>}
    </section>
    <div className="suggestion-heading"><span>Suggested for you</span><button className="text-button" type="button">See all</button></div>
    {suggestions.map(person => <div className="suggestion" key={person.name}><img src={person.avatar} alt="" loading="lazy"/><div><strong>{person.name}</strong><small>{person.detail}</small></div><button className="text-button" type="button">Follow</button></div>)}
    <p className="footer-note">About · Help · Privacy · Terms<br/>© 2026 VEYRA</p>
  </aside>
}
