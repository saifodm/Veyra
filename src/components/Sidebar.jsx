import { NavLink } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Home, Compass, TrendingUp, Clapperboard, Send, Heart, PlusSquare, UserRound, Settings, Feather } from 'lucide-react'

const links = [
  [Home, 'Home', '/'], [Compass, 'Explore', '/explore'], [TrendingUp, 'Trending', '/trending'], [Clapperboard, 'Reels', '/reels'],
  [Send, 'Messages', '/messages'], [Heart, 'Notifications', '/notifications'],
  [PlusSquare, 'Create', '/create'], [UserRound, 'Profile', '/profile'],
]
export default function Sidebar({ role }) {
  const {user}=useAuth()
  const [unread,setUnread]=useState(0)
  useEffect(()=>{if(!user?.id)return;let alive=true;const load=async()=>{const {count,error}=await supabase.from('veyra_notifications').select('id',{count:'exact',head:true}).eq('user_id',user.id).eq('is_read',false);if(alive&&!error)setUnread(count||0)};load();const channel=supabase.channel('sidebar-notification-count-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'veyra_notifications',filter:'user_id=eq.'+user.id},load).subscribe(()=>load());const poll=setInterval(load,5000);return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel)}},[user?.id])
  return <aside className="sidebar">
    <NavLink to="/" className="brand"><span className="brand-mark"><Feather size={19}/></span><span>veyra</span></NavLink>
    <nav className="nav-links">{links.map(([Icon, label, to]) =>
      <NavLink key={label} to={to} end={to === '/'} className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}>
        <Icon size={21} strokeWidth={1.8}/><span>{label}</span>{label==='Notifications'&&unread>0&&<b className="sidebar-notification-badge">{unread>99?'99+':unread}</b>}
      </NavLink>)}</nav>
    <NavLink to="/settings" className="nav-link settings-link"><Settings size={21}/><span>Settings</span></NavLink>
  </aside>
}