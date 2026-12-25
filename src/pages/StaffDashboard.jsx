import { useCallback, useEffect, useState } from 'react'
import { Activity, Crown, Shield, ShieldCheck, Users, Search, RefreshCw, UserRound, AlertCircle, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const roleLabels = {
  owner: 'Owner',
  admin: 'Admin',
  moderator: 'Moderator',
  user: 'User',
  subscribed_member: 'Subscribed member',
}
const roleOptions = ['admin', 'moderator', 'user', 'subscribed_member']

export default function StaffDashboard() {
  const { user, role } = useAuth()
  const [users, setUsers] = useState([])
  const [counts, setCounts] = useState({})
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const canManage = role === 'owner' || role === 'admin'

  const load = useCallback(async (search = '') => {
    if (!supabase) return
    setLoading(true)
    setError('')
    const [userResult, countResult] = await Promise.all([
      supabase.rpc('list_veyra_users', { p_search: search.trim(), p_limit: 100 }),
      supabase.rpc('get_veyra_role_counts'),
    ])
    if (userResult.error) setError(userResult.error.message)
    else setUsers(userResult.data || [])
    if (countResult.error) setError(current => current || countResult.error.message)
    else setCounts(Object.fromEntries((countResult.data || []).map(item => [item.role, Number(item.total)])))
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function changeRole(target, nextRole) {
    if (!canManage || !target || target.id === user?.id || target.role === 'owner') return
    setBusyId(target.id)
    setError('')
    setNotice('')
    const { error: rpcError } = await supabase.rpc('set_veyra_user_role', {
      p_user_id: target.id,
      p_role: nextRole,
    })
    if (rpcError) setError(rpcError.message)
    else {
      setNotice(`${target.username} is now ${roleLabels[nextRole]}.`)
      await load(query)
    }
    setBusyId('')
  }

  const statCards = [
    { label: 'Total accounts', value: Object.values(counts).reduce((sum, n) => sum + n, 0), icon: Users },
    { label: 'Admins', value: counts.admin || 0, icon: ShieldCheck },
    { label: 'Moderators', value: counts.moderator || 0, icon: Shield },
    { label: 'Subscribed members', value: counts.subscribed_member || 0, icon: Crown },
  ]

  return <section className="staff-page">
    <div className="staff-heading">
      <div><span className="eyebrow">VEYRA CONTROL CENTER</span><h1>{role === 'owner' ? 'Owner dashboard' : 'Staff dashboard'}</h1><p>Manage platform access, staff roles and account visibility.</p></div>
      <div className="staff-current-role"><Crown size={15}/><span>{roleLabels[role] || 'User'}</span></div>
    </div>

    <div className="staff-stats">
      {statCards.map(({ label, value, icon: Icon }) => <article className="staff-stat" key={label}><span className="staff-stat-icon"><Icon size={18}/></span><span className="staff-stat-label">{label}</span><strong>{loading ? '—' : value}</strong></article>)}
    </div>

    <div className="staff-section-head"><div><h2>Account management</h2><p>Search accounts and review their current access level.</p></div><button className="staff-refresh" onClick={() => load(query)} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>

    <form className="staff-search" onSubmit={event => { event.preventDefault(); load(query) }}>
      <Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search username, name or email"/><button type="submit">Search</button>
    </form>

    {error && <div className="staff-message staff-error"><AlertCircle size={16}/>{error}</div>}
    {notice && <div className="staff-message staff-success"><CheckCircle2 size={16}/>{notice}</div>}

    <div className="staff-table-wrap">
      <table className="staff-table">
        <thead><tr><th>Account</th><th>Email</th><th>Role</th><th>Joined</th>{canManage && <th>Manage role</th>}</tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={canManage ? 5 : 4} className="staff-empty">Loading accounts…</td></tr>
          : users.length === 0 ? <tr><td colSpan={canManage ? 5 : 4} className="staff-empty">No accounts found.</td></tr>
          : users.map(account => {
            const protectedAccount = account.role === 'owner' || account.id === user?.id || (role === 'admin' && account.role === 'admin')
            const options = role === 'owner' ? roleOptions : roleOptions.filter(item => item !== 'admin')
            return <tr key={account.id}>
              <td><div className="staff-user"><span className="staff-avatar"><UserRound size={17}/></span><span><strong>{account.display_name || account.username}</strong><small>@{account.username}</small></span></div></td>
              <td className="staff-email">{account.email || '—'}</td>
              <td><span className={`role-pill role-${account.role}`}>{roleLabels[account.role] || account.role}</span></td>
              <td className="staff-date">{new Date(account.created_at).toLocaleDateString()}</td>
              {canManage && <td>{protectedAccount ? <span className="staff-protected">{account.role === 'owner' ? 'Protected owner' : account.id === user?.id ? 'Your account' : 'Protected admin'}</span> : <select aria-label={`Change role for ${account.username}`} value={account.role} disabled={busyId === account.id} onChange={event => changeRole(account, event.target.value)}>{options.map(option => <option key={option} value={option}>{roleLabels[option]}</option>)}</select>}</td>}
            </tr>
          })}
        </tbody>
      </table>
    </div>
    <div className="staff-footnote"><Activity size={14}/> Role changes are checked by Supabase. The Owner account cannot be changed through this dashboard.</div>
  </section>
}
