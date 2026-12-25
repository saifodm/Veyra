import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Crown, Shield, ShieldCheck, Users, Search, RefreshCw, UserRound, AlertCircle, CheckCircle2, LockKeyhole, Eye, UserCog } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const roleLabels = {
  owner: 'Owner',
  admin: 'Admin',
  moderator: 'Moderator',
  user: 'User',
  subscribed_member: 'Subscribed member',
}
const roleOptions = ['admin', 'moderator', 'user']

export default function StaffDashboard() {
  const { user, role } = useAuth()
  const [users, setUsers] = useState([])
  const [counts, setCounts] = useState({})
  const [query, setQuery] = useState('')
  const [view, setView] = useState('all')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const isModerator = role === 'moderator'
  const canManage = isOwner || isAdmin
  const canSeeEmail = canManage

  const load = useCallback(async (search = '') => {
    if (!supabase) return
    setLoading(true)
    setError('')
    const [userResult, countResult] = await Promise.all([
      supabase.rpc('list_veyra_users', { p_search: search.trim(), p_limit: 200 }),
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
    if (!isOwner && (target.role === 'admin' || nextRole === 'admin')) return
    if (!roleOptions.includes(nextRole)) return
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

  const filteredUsers = useMemo(() => users.filter(account => {
    if (view === 'staff') return ['owner', 'admin', 'moderator'].includes(account.role)
    if (view === 'members') return ['user', 'subscribed_member'].includes(account.role)
    return true
  }), [users, view])

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const staffTotal = (counts.owner || 0) + (counts.admin || 0) + (counts.moderator || 0)
  const statCards = [
    { label: 'Total accounts', value: total, icon: Users },
    { label: 'Admins', value: counts.admin || 0, icon: ShieldCheck },
    { label: 'Moderators', value: counts.moderator || 0, icon: Shield },
    { label: 'Subscribed members', value: counts.subscribed_member || 0, icon: Crown },
  ]

  return <section className="staff-page">
    <div className="staff-heading">
      <div><span className="eyebrow">VEYRA CONTROL CENTER</span><h1>{isOwner ? 'Owner dashboard' : isAdmin ? 'Admin dashboard' : 'Moderator dashboard'}</h1><p>{isOwner ? 'Full platform oversight, staff appointments and account controls.' : isAdmin ? 'Manage community access and moderation staff while protecting Owner controls.' : 'Review the account directory and staff structure with read-only access.'}</p></div>
      <div className={`staff-current-role role-pill role-${role}`}>{isOwner ? <Crown size={15}/> : isAdmin ? <ShieldCheck size={15}/> : <Shield size={15}/>}<span>{roleLabels[role] || 'User'}</span></div>
    </div>

    <div className="staff-stats">
      {statCards.map(({ label, value, icon: Icon }) => <article className="staff-stat" key={label}><span className="staff-stat-icon"><Icon size={18}/></span><span className="staff-stat-label">{label}</span><strong>{loading ? '—' : value}</strong></article>)}
    </div>

    <div className="staff-overview-grid">
      <article className="staff-overview-card"><span className="staff-overview-icon"><UserCog size={17}/></span><div><strong>{loading ? '—' : staffTotal}</strong><span>Staff accounts</span></div><small>Owner, Admin and Moderator</small></article>
      <article className="staff-overview-card"><span className="staff-overview-icon"><LockKeyhole size={17}/></span><div><strong>{isOwner ? 'Full access' : isAdmin ? 'Limited staff' : 'Read only'}</strong><span>Your permission level</span></div><small>{isOwner ? 'Only you can appoint or remove Admins.' : isAdmin ? 'You cannot change Admin or Owner roles.' : 'You cannot change roles or account access.'}</small></article>
    </div>

    {isOwner && <section className="staff-role-panel owner-panel"><div className="staff-panel-icon"><Crown size={18}/></div><div><span className="eyebrow">OWNER EXCLUSIVE</span><h2>Admin appointments</h2><p>You are the only account allowed to appoint or remove Admins. Use the account directory below to promote a trusted account to Admin or return an Admin to a lower role.</p></div><span className="staff-exclusive-tag">Owner only</span></section>}

    {isAdmin && <section className="staff-role-panel admin-panel"><div className="staff-panel-icon"><ShieldCheck size={18}/></div><div><span className="eyebrow">ADMIN ACCESS</span><h2>Moderator and member management</h2><p>You can appoint or remove Moderators and manage regular accounts. Admin and Owner roles are protected and can only be changed by the Owner.</p></div></section>}

    {isModerator && <section className="staff-role-panel moderator-panel"><div className="staff-panel-icon"><Eye size={18}/></div><div><span className="eyebrow">MODERATOR ACCESS</span><h2>Staff directory · read only</h2><p>You can search and review accounts and role badges. Email addresses and role-changing controls are hidden from Moderator access.</p></div></section>}

    <div className="staff-section-head"><div><h2>{isModerator ? 'Account directory' : 'User management'}</h2><p>{isModerator ? 'Review account names, join dates and role labels.' : 'Search accounts, review access levels and manage permitted roles.'}</p></div><button className="staff-refresh" onClick={() => load(query)} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>

    <form className="staff-search" onSubmit={event => { event.preventDefault(); load(query) }}>
      <Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder={canSeeEmail ? 'Search username, name or email' : 'Search username or display name'}/><button type="submit">Search</button>
    </form>

    <div className="staff-directory-toolbar">
      <div className="staff-directory-tabs">
        <button className={view === 'all' ? 'active' : ''} onClick={() => setView('all')} type="button">All accounts</button>
        <button className={view === 'staff' ? 'active' : ''} onClick={() => setView('staff')} type="button">Staff team</button>
        <button className={view === 'members' ? 'active' : ''} onClick={() => setView('members')} type="button">Members</button>
      </div>
      <span>{loading ? 'Loading…' : `${filteredUsers.length} shown`}</span>
    </div>

    {error && <div className="staff-message staff-error"><AlertCircle size={16}/>{error}</div>}
    {notice && <div className="staff-message staff-success"><CheckCircle2 size={16}/>{notice}</div>}

    <div className="staff-table-wrap">
      <table className="staff-table">
        <thead><tr><th>Account</th>{canSeeEmail && <th>Email</th>}<th>Role badge</th><th>Joined</th>{canManage && <th>Manage role</th>}</tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={(canSeeEmail ? 1 : 0) + (canManage ? 2 : 1) + 2} className="staff-empty">Loading accounts…</td></tr>
          : filteredUsers.length === 0 ? <tr><td colSpan={(canSeeEmail ? 1 : 0) + (canManage ? 2 : 1) + 2} className="staff-empty">No accounts found.</td></tr>
          : filteredUsers.map(account => {
            const protectedAccount = account.role === 'owner' || account.id === user?.id || (!isOwner && account.role === 'admin')
            const options = isOwner ? roleOptions : roleOptions.filter(item => item !== 'admin')
            return <tr key={account.id}>
              <td><div className="staff-user"><span className="staff-avatar"><UserRound size={17}/></span><span><strong>{account.display_name || account.username}</strong><small>@{account.username}</small></span></div></td>
              {canSeeEmail && <td className="staff-email">{account.email || '—'}</td>}
              <td><span className={`role-pill role-${account.role}`}>{roleLabels[account.role] || account.role}</span></td>
              <td className="staff-date">{new Date(account.created_at).toLocaleDateString()}</td>
              {canManage && <td>{protectedAccount ? <span className="staff-protected">{account.role === 'owner' ? 'Protected owner' : account.id === user?.id ? 'Your account' : 'Protected admin'}</span> : <select aria-label={`Change role for ${account.username}`} value={account.role} disabled={busyId === account.id} onChange={event => changeRole(account, event.target.value)}>{options.map(option => <option key={option} value={option}>{roleLabels[option]}</option>)}</select>}</td>}
            </tr>
          })}
        </tbody>
      </table>
    </div>
    <div className="staff-footnote"><Activity size={14}/>{isOwner ? 'Owner controls are exclusive to your account. All role changes are validated by Supabase.' : isAdmin ? 'Admin controls cannot modify the Owner or another Admin. Supabase validates every role change.' : 'Moderator access is read-only. Role badges and account access are protected by Supabase.'}</div>
  </section>
}
