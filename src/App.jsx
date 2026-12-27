import { useEffect, useState } from 'react'
import { Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Search, Menu, LogOut, UserRound, ChevronDown, Settings, ShieldCheck, Hash, BarChart3, Megaphone, X } from 'lucide-react'
import Sidebar from './components/Sidebar'
import RightRail from './components/RightRail'
import Home from './pages/Home'
import StaffDashboard from './pages/StaffDashboard'
import Profile from './pages/Profile'
import AuthPage from './components/AuthPage'
import { SearchPage, ExplorePage, NotificationsPage, MessagesPage, SettingsPage, TrendingPage } from './pages/PlatformPages'
import { CreatorDashboard, PostInsightsPage, CreatePostPage, PostDetailPage, ReelsPage, CloseFriendsPage, VerificationPage, PrivacyCenterPage, VerificationReviewPage } from './pages/CreatorFeatures'
import { useAuth } from './contexts/AuthContext'
import { supabase } from './lib/supabase'
import { isSupabaseConfigured } from './lib/supabase'

const pageNames = { '/staff': 'Staff dashboard', '/search': 'Search', '/explore': 'Explore', '/trending': 'Trending', '/reels': 'Reels', '/messages': 'Messages', '/notifications': 'Notifications', '/profile': 'Your profile', '/settings': 'Settings', '/create': 'Create a post' }
function Placeholder({ title }) { return <section className="placeholder"><span className="eyebrow">COMING INTO FOCUS</span><h1>{title}</h1><p>This space is part of the Veyra foundation. We'll build its working features in the next phases.</p></section> }

function SignedInApp() {
  const location = useLocation()
  const navigate = useNavigate()
  const title = pageNames[location.pathname]
  const { user, profile, role, signOut } = useAuth()
  const [searchText,setSearchText]=useState('')
  const [searchResults,setSearchResults]=useState([])
  const [searchOpen,setSearchOpen]=useState(false)
  const [activeAnnouncement,setActiveAnnouncement]=useState(null)
  const [dismissedAnnouncement,setDismissedAnnouncement]=useState('')
  const [platformState,setPlatformState]=useState({})
  useEffect(()=>{let alive=true;const load=async()=>{const {data,error}=await supabase.rpc('get_veyra_public_platform_state');if(alive&&!error)setPlatformState(Object.fromEntries((data||[]).map(row=>[row.setting_key,row.setting_value===true||row.setting_value==='true'])))};load();const channel=supabase.channel('veyra-platform-settings-live').on('postgres_changes',{event:'*',schema:'public',table:'veyra_platform_settings'},load).subscribe();const poll=setInterval(load,30000);return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel)}},[])
  useEffect(()=>{let alive=true;const load=async()=>{const now=new Date().toISOString();const {data,error}=await supabase.from('veyra_staff_announcements').select('id,title,body,severity,created_at').eq('is_published',true).or('ends_at.is.null,ends_at.gt.'+now).order('created_at',{ascending:false}).limit(1).maybeSingle();if(alive&&!error)setActiveAnnouncement(data||null)};load();const channel=supabase.channel('veyra-announcement-banner').on('postgres_changes',{event:'*',schema:'public',table:'veyra_staff_announcements'},load).subscribe();const poll=setInterval(load,30000);return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel)}},[])
  useEffect(()=>{let active=true;const term=searchText.trim();if(term.length<2){setSearchResults([]);return}const timer=setTimeout(async()=>{const {supabase}=await import('./lib/supabase');const [main,people]=await Promise.all([supabase.rpc('search_veyra',{p_query:term}),supabase.rpc('search_veyra_people',{p_query:term})]);const users=(people.data||[]).map(person=>({id:person.id,result_type:'user',title:person.display_name||person.username,subtitle:'@'+person.username,avatar_url:person.avatar_url,is_private:person.is_private}));const existing=new Set((main.data||[]).filter(item=>item.result_type==='user').map(item=>item.id));if(active)setSearchResults([...(main.data||[]),...users.filter(item=>!existing.has(item.id))])},220);return()=>{active=false;clearTimeout(timer)}},[searchText])
  async function handleSignOut() {
    try { await signOut(); navigate('/', { replace: true }) }
    catch (error) { console.error('Sign out failed:', error.message) }
  }
  return <div className="app-shell">
    <Sidebar role={role}/>
    <header className="mobile-header"><button className="icon-button" aria-label="Menu"><Menu/></button><span className="brand-word">veyra</span><button className="icon-button" onClick={handleSignOut} aria-label="Log out"><LogOut size={19}/></button></header>
    <main className="main-area">
      <div className="topbar"><div className="top-search-wrap"><div className="search-box"><Search size={17}/><input value={searchText} onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearchText(e.target.value);setSearchOpen(true)}} onKeyDown={e=>{if(e.key==='Escape')setSearchOpen(false)}} placeholder="Search people, posts and hashtags"/></div>{searchOpen&&searchText.trim().length>=2&&<div className="top-search-results">{searchResults.length?searchResults.map(item=><NavLink key={item.result_type+item.id} to={item.result_type==='user'?'/profile/'+item.subtitle.slice(1):item.result_type==='hashtag'?'/explore?tag='+encodeURIComponent(item.title.slice(1)):'/explore'} onClick={()=>{setSearchOpen(false);setSearchText('')}}><span className="top-search-avatar">{item.avatar_url?<img src={item.avatar_url} alt=""/>:item.result_type==='hashtag'?<Hash/>:<Search/>}</span><span><strong>{item.title}</strong><small>{item.result_type==='user'?item.subtitle:item.result_type}</small></span></NavLink>):<p>No results found</p>}</div>}</div><details className="account-menu">
        <summary className="account-chip" aria-label="Open account menu">
          <span className="account-avatar">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <UserRound size={16}/>}</span>
          <span className="account-name">{user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Your account'}</span>
          {role !== 'user' && <span className={`account-role-badge role-${role}`}>{role === 'subscribed_member' ? 'Subscribed' : role}</span>}
          <ChevronDown className="account-chevron" size={15}/>
        </summary>
        <div className="account-dropdown">
          <div className="account-dropdown-header">
            <span className="account-dropdown-avatar">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <UserRound size={19}/>}</span>
            <div className="account-dropdown-identity"><strong>{user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Your account'}</strong>
            <small>{user?.email || ''}</small></div>
          </div>
          <NavLink to="/profile" className="account-dropdown-link"><UserRound size={16}/> My Profile</NavLink>
          <NavLink to="/settings" className="account-dropdown-link"><Settings size={16}/> Edit Settings</NavLink>
          <NavLink to="/creator" className="account-dropdown-link"><BarChart3 size={16}/> Creator Dashboard</NavLink>
          <NavLink to="/privacy" className="account-dropdown-link"><ShieldCheck size={16}/> Privacy & Security</NavLink>
          {(role === 'owner' || role === 'admin' || role === 'moderator') && <NavLink to="/staff" className="account-dropdown-link"><ShieldCheck size={16}/>{role === 'owner' ? 'Owner Dashboard' : role === 'admin' ? 'Admin Dashboard' : 'Staff Dashboard'}</NavLink>}
          <div className="account-dropdown-divider"/>
          <button className="account-dropdown-link account-dropdown-logout" onClick={handleSignOut}><LogOut size={16}/> Log Out</button>
        </div>
      </details></div>
      {platformState.maintenance_mode&& !['owner','admin','moderator'].includes(role)&&<aside className="veyra-announcement-banner warning"><span className="veyra-announcement-mark"><ShieldCheck size={17}/></span><div><strong>Veyra is in maintenance mode</strong><p>Some actions may be temporarily unavailable while the platform is being updated.</p></div></aside>}
      {activeAnnouncement&&dismissedAnnouncement!==activeAnnouncement.id&&<aside className={'veyra-announcement-banner '+activeAnnouncement.severity}><span className="veyra-announcement-mark"><Megaphone size={17}/></span><div><strong>{activeAnnouncement.title}</strong><p>{activeAnnouncement.body}</p></div><button type="button" aria-label="Dismiss announcement" onClick={()=>setDismissedAnnouncement(activeAnnouncement.id)}><X size={17}/></button></aside>}
      <div className="content-grid"><Routes><Route path="/" element={<Home/>}/><Route path="/staff" element={role === 'owner' || role === 'admin' || role === 'moderator' ? <StaffDashboard/> : <Placeholder title="Staff access required"/>}/><Route path="/search" element={<SearchPage/>}/><Route path="/explore" element={<ExplorePage/>}/><Route path="/trending" element={<TrendingPage/>}/><Route path="/reels" element={<ReelsPage/>}/><Route path="/create" element={platformState.posting_enabled===false?<Placeholder title="Posting is temporarily disabled"/>:<CreatePostPage/>}/><Route path="/post/:id" element={<PostDetailPage/>}/><Route path="/creator" element={<CreatorDashboard/>}/><Route path="/insights" element={<PostInsightsPage/>}/><Route path="/close-friends" element={<CloseFriendsPage/>}/><Route path="/verification" element={<VerificationPage/>}/><Route path="/staff/verification" element={role === 'owner' || role === 'admin' ? <VerificationReviewPage/> : <Placeholder title="Staff access required"/>}/><Route path="/privacy" element={<PrivacyCenterPage/>}/><Route path="/notifications" element={<NotificationsPage/>}/><Route path="/messages" element={platformState.messaging_enabled===false?<Placeholder title="Messaging is temporarily disabled"/>:<MessagesPage/>}/><Route path="/settings" element={<SettingsPage/>}/><Route path="/profile" element={<Profile/>}/><Route path="/profile/:username" element={<Profile/>}/><Route path="*" element={<Placeholder title={title || 'Welcome to Veyra'}/>}/></Routes>{location.pathname !== '/staff' && <RightRail/>}</div>
    </main>
    <nav className="mobile-nav"><NavLink to="/" end>Home</NavLink><NavLink to="/explore">Explore</NavLink><NavLink to="/create">Create</NavLink><NavLink to="/messages">Inbox</NavLink><NavLink to="/profile">Profile</NavLink></nav>
  </div>
}

export default function App() {
  const { user, loading } = useAuth()
  if (!isSupabaseConfigured) return <div className="config-screen"><span className="brand-word">veyra</span><h1>Connect your Veyra project</h1><p>Supabase settings are missing. Check that your .env file contains the project URL and public key, then restart the development server.</p></div>
  if (loading) return <div className="auth-loading"><span className="brand-word">veyra</span><span>Getting your space ready…</span></div>
  return user ? <SignedInApp/> : <AuthPage/>
}
