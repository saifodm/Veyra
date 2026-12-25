import { NavLink } from 'react-router-dom'
import { Home, Compass, Clapperboard, Send, Heart, PlusSquare, UserRound, Settings, Feather, ShieldCheck } from 'lucide-react'

const links = [
  [Home, 'Home', '/'], [Compass, 'Explore', '/explore'], [Clapperboard, 'Reels', '/reels'],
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
    {(role === 'owner' || role === 'admin' || role === 'moderator') && <NavLink to="/staff" className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}><ShieldCheck size={21}/><span>{role === 'owner' ? 'Owner dashboard' : 'Staff dashboard'}</span></NavLink>}
    <NavLink to="/settings" className="nav-link settings-link"><Settings size={21}/><span>Settings</span></NavLink>
  </aside>
}