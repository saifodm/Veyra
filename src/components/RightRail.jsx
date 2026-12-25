import { suggestions } from '../data/demo'
import { useAuth } from '../contexts/AuthContext'

export default function RightRail() {
  const { user } = useAuth()
  const displayName = user?.user_metadata?.display_name || user?.user_metadata?.username || user?.email?.split('@')[0] || 'Your account'
  const username = user?.user_metadata?.username ? '@' + user.user_metadata.username : (user?.email || 'Your Veyra account')
  const avatar = user?.user_metadata?.avatar_url

  return <aside className="right-rail">
    <div className="my-account">
      {avatar ? <img src={avatar} alt="" /> : <span className="account-avatar"><span>{displayName.slice(0, 1).toUpperCase()}</span></span>}
      <div><strong>{displayName}</strong><small>{username}</small></div>
      <span className="text-button">You</span>
    </div>
    <div className="suggestion-heading"><span>Suggested for you</span><button className="text-button" type="button">See all</button></div>
    {suggestions.map(person => <div className="suggestion" key={person.name}>
      <img src={person.avatar} alt="" loading="lazy"/><div><strong>{person.name}</strong><small>{person.detail}</small></div><button className="text-button" type="button">Follow</button>
    </div>)}
    <p className="footer-note">About · Help · Privacy · Terms<br/>© 2026 VEYRA</p>
  </aside>
}
