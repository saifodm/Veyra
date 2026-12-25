import { NavLink } from 'react-router-dom'
import { Home, Compass, TrendingUp, Clapperboard, Send, Heart, PlusSquare, UserRound, Settings, Feather } from 'lucide-react'

const links = [
  [Home, 'Home', '/'], [Compass, 'Explore', '/explore'], [TrendingUp, 'Trending', '/trending'], [Clapperboard, 'Reels', '/reels'],
  [Send, 'Messages', '/messages'], [Heart, 'Notifications', '/notifications'],
  [PlusSquare, 'Create', '/create'], [UserRound, 'Profile', '/profile'],
]
export default function Sidebar({ role }) {
  return <aside className="sidebar">
    <NavLink to="/" className="brand"><span className="brand-mark"><Feather size={19}/></span><span>veyra</span></NavLink>
    <nav className="nav-links">{links.map(([Icon, label, to]) =>
      <NavLink key={label} to={to} end={to === '/'} className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}>
        <Icon size={21} strokeWidth={1.8}/><span>{label}</span>
      </NavLink>)}</nav>
    <NavLink to="/settings" className="nav-link settings-link"><Settings size={21}/><span>Settings</span></NavLink>
  </aside>
}