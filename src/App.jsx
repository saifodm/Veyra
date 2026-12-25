import { Routes, Route, useLocation } from 'react-router-dom'
import { Search, Bell, Menu } from 'lucide-react'
import Sidebar from './components/Sidebar'
import RightRail from './components/RightRail'
import Home from './pages/Home'

const pageNames = { '/explore': 'Explore', '/reels': 'Reels', '/messages': 'Messages', '/notifications': 'Notifications', '/profile': 'Your profile', '/settings': 'Settings', '/create': 'Create a post' }
function Placeholder({ title }) { return <section className="placeholder"><span className="eyebrow">COMING INTO FOCUS</span><h1>{title}</h1><p>This space is part of the Veyra foundation. We'll build its working features in the next phases.</p></section> }
export default function App() {
  const location = useLocation()
  const title = pageNames[location.pathname]
  return <div className="app-shell">
    <Sidebar/>
    <header className="mobile-header"><button className="icon-button"><Menu/></button><span className="brand-word">veyra</span><button className="icon-button"><Bell/></button></header>
    <main className="main-area">
      {title && <div className="topbar"><div className="search-box"><Search size={17}/><span>Search people, places and ideas</span></div><button className="icon-button"><Bell size={20}/></button></div>}
      <div className="content-grid"><Routes><Route path="/" element={<Home/>}/><Route path="*" element={<Placeholder title={title || 'Welcome to Veyra'}/>}/></Routes><RightRail/></div>
    </main>
    <nav className="mobile-nav"><a href="/">Home</a><a href="/explore">Explore</a><a href="/create">Create</a><a href="/messages">Inbox</a><a href="/profile">Profile</a></nav>
  </div>
}