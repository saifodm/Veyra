import { suggestions } from '../data/demo'
export default function RightRail() {
  return <aside className="right-rail">
    <div className="my-account">
      <img src="https://i.pravatar.cc/100?img=12" />
      <div><strong>your.profile</strong><small>Your space on Veyra</small></div>
      <button className="text-button">Switch</button>
    </div>
    <div className="suggestion-heading"><span>Suggested for you</span><button className="text-button">See all</button></div>
    {suggestions.map(person => <div className="suggestion" key={person.name}>
      <img src={person.avatar}/><div><strong>{person.name}</strong><small>{person.detail}</small></div><button className="text-button">Follow</button>
    </div>)}
    <p className="footer-note">About · Help · Privacy · Terms<br/>© 2026 VEYRA</p>
  </aside>
}