import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Crown, Shield, ShieldCheck, Users, Search, RefreshCw, UserRound, AlertCircle, CheckCircle2, LockKeyhole, Eye, UserCog, Flag, BarChart3, ClipboardList, X, CalendarDays, FileText, BadgeCheck, Megaphone, Server, Settings2, Trash2, Plus, Save, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const roleLabels = { owner: 'Owner', admin: 'Admin', moderator: 'Moderator', user: 'User', subscribed_member: 'Subscribed member' }
const roleOptions = ['admin', 'moderator', 'subscribed_member', 'user']
const sections = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'reports', label: 'Moderation', icon: Flag },
  { id: 'content', label: 'Content', icon: FileText },
  { id: 'memberships', label: 'Memberships', icon: Crown },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'audit', label: 'Audit log', icon: ClipboardList },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'controls', label: 'Platform controls', icon: Settings2 },
  { id: 'health', label: 'System health', icon: Server },
]

export default function StaffDashboard() {
  const { user, role } = useAuth()
  const [users, setUsers] = useState([])
  const [counts, setCounts] = useState({})
  const [query, setQuery] = useState('')
  const [view, setView] = useState('all')
  const [section, setSection] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedUser, setSelectedUser] = useState(null)
  const [userPosts, setUserPosts] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [reports, setReports] = useState([])
  const [reportFilter, setReportFilter] = useState('open')
  const [activity, setActivity] = useState([])
  const [audit, setAudit] = useState([])
  const [panelLoading, setPanelLoading] = useState(false)
  const [announcements, setAnnouncements] = useState([])
  const [announcementForm, setAnnouncementForm] = useState({ id: '', title: '', body: '', severity: 'info', is_published: true, ends_at: '' })
  const [platformSettings, setPlatformSettings] = useState([])
  const [healthMetrics, setHealthMetrics] = useState([])
  const [savingAnnouncement, setSavingAnnouncement] = useState(false)
  const [contentItems, setContentItems] = useState([])
  const [contentSearch, setContentSearch] = useState('')
  const [contentType, setContentType] = useState('all')
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const isModerator = role === 'moderator'
  const canManage = isOwner || isAdmin
  const canSeeEmail = canManage
  const visibleSections = sections.filter(item => (item.id !== 'announcements' || canManage) && (item.id !== 'controls' || isOwner))

  const load = useCallback(async (search = '') => {
    if (!supabase) return
    setLoading(true); setError('')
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

  const loadPanel = useCallback(async (nextSection = section, status = reportFilter) => {
    setPanelLoading(true); setError('')
    try {
      if (nextSection === 'content') {
        const { data, error: e } = await supabase.rpc('list_veyra_staff_content', { p_type: contentType, p_search: contentSearch.trim(), p_limit: 150 })
        if (e) throw e
        setContentItems(data || [])
      } else if (nextSection === 'reports') {
        const { data, error: e } = await supabase.rpc('list_veyra_staff_reports', { p_status: status })
        if (e) throw e
        setReports(data || [])
      } else if (nextSection === 'activity') {
        const { data, error: e } = await supabase.rpc('get_veyra_staff_activity')
        if (e) throw e
        setActivity(data || [])
      } else if (nextSection === 'audit') {
        const [legacy, extra] = await Promise.all([
          supabase.rpc('list_veyra_staff_audit'),
          supabase.rpc('list_veyra_staff_audit_events'),
        ])
        if (legacy.error) throw legacy.error
        if (extra.error) throw extra.error
        const legacyRows = (legacy.data || []).map(item => ({ ...item, source: 'staff' }))
        const extraRows = (extra.data || []).map(item => ({
          ...item,
          target_username: item.target_type === 'announcement' ? 'announcement' : item.target_id,
          source: 'platform',
        }))
        setAudit([...legacyRows, ...extraRows].sort((a,b) => new Date(b.created_at)-new Date(a.created_at)).slice(0,250))
      } else if (nextSection === 'announcements') {
        const { data, error: e } = await supabase.rpc('list_veyra_staff_announcements')
        if (e) throw e
        setAnnouncements(data || [])
      } else if (nextSection === 'controls') {
        const { data, error: e } = await supabase.rpc('get_veyra_platform_settings')
        if (e) throw e
        setPlatformSettings(data || [])
      } else if (nextSection === 'health') {
        const { data, error: e } = await supabase.rpc('get_veyra_system_health')
        if (e) throw e
        setHealthMetrics(data || [])
      }
    } catch (e) { setError(e.message || 'Could not load this dashboard section.') }
    finally { setPanelLoading(false) }
  }, [section, reportFilter, contentType, contentSearch])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (section !== 'overview') loadPanel(section, reportFilter) }, [section, reportFilter, loadPanel])

  async function changeRole(target, nextRole) {
    if (!canManage || !target || target.id === user?.id || target.role === 'owner') return
    if (!isOwner && (target.role === 'admin' || nextRole === 'admin')) return
    if (!roleOptions.includes(nextRole)) return
    setBusyId(target.id); setError(''); setNotice('')
    const { error: rpcError } = await supabase.rpc('set_veyra_user_role', { p_user_id: target.id, p_role: nextRole })
    if (rpcError) setError(rpcError.message)
    else { setNotice(`${target.username} is now ${roleLabels[nextRole]}.`); await load(query); if (section === 'audit') loadPanel('audit') }
    setBusyId('')
  }

  async function openUser(account) {
    setSelectedUser(account); setDetailLoading(true); setUserPosts([])
    const [detail, posts] = await Promise.all([
      supabase.rpc('get_veyra_staff_user', { p_user_id: account.id }),
      supabase.rpc('get_veyra_staff_user_posts', { p_user_id: account.id }),
    ])
    if (detail.error) setError(detail.error.message)
    else setSelectedUser({ ...account, ...(detail.data?.[0] || {}) })
    if (posts.error) setError(current => current || posts.error.message)
    else setUserPosts(posts.data || [])
    setDetailLoading(false)
  }

  async function saveAnnouncement(event) {
    event.preventDefault()
    if (!canManage) return
    setSavingAnnouncement(true); setError(''); setNotice('')
    const { error: e } = await supabase.rpc('save_veyra_staff_announcement', {
      p_id: announcementForm.id || null, p_title: announcementForm.title.trim(), p_body: announcementForm.body.trim(),
      p_severity: announcementForm.severity, p_is_published: !!announcementForm.is_published,
      p_ends_at: announcementForm.ends_at ? new Date(announcementForm.ends_at).toISOString() : null,
    })
    if (e) setError(e.message)
    else { setNotice('Announcement saved.'); setAnnouncementForm({ id: '', title: '', body: '', severity: 'info', is_published: true, ends_at: '' }); await loadPanel('announcements') }
    setSavingAnnouncement(false)
  }

  async function deleteAnnouncement(id) {
    if (!canManage || !window.confirm('Delete this announcement?')) return
    const { error: e } = await supabase.rpc('delete_veyra_staff_announcement', { p_id: id })
    if (e) setError(e.message); else { setNotice('Announcement deleted.'); await loadPanel('announcements') }
  }

  async function changePlatformSetting(key, value) {
    if (!isOwner) return
    setPlatformSettings(items => items.map(item => item.setting_key === key ? { ...item, setting_value: value } : item))
    const { error: e } = await supabase.rpc('set_veyra_platform_setting', { p_key: key, p_value: value })
    if (e) { setError(e.message); await loadPanel('controls') }
    else setNotice('Platform setting updated.')
  }

  async function deleteContent(item) {
    if (!window.confirm('Permanently remove this '+item.content_type+'? This cannot be undone.')) return
    setBusyId(item.content_id); setError(''); setNotice('')
    const { error: e } = await supabase.rpc('delete_veyra_staff_content', { p_type: item.content_type, p_content_id: item.content_id })
    if (e) setError(e.message)
    else { setNotice('Content removed.'); await loadPanel('content') }
    setBusyId('')
  }

  async function updateReport(report, status) {
    setBusyId(report.id); setError('')
    const { error: e } = await supabase.rpc('set_veyra_report_status', { p_report_id: report.id, p_status: status })
    if (e) setError(e.message)
    else { setNotice('Report status updated.'); await loadPanel('reports', reportFilter) }
    setBusyId('')
  }

  async function updateUserControl(kind, value) {
    if (!selectedUser) return
    const rpc = kind === 'verified' ? 'set_veyra_verified' : 'set_veyra_account_status'
    const args = kind === 'verified'
      ? { p_user_id: selectedUser.id, p_verified: value }
      : { p_user_id: selectedUser.id, p_status: value }
    const { error: e } = await supabase.rpc(rpc, args)
    if (e) setError(e.message)
    else {
      setSelectedUser(current => ({ ...current, ...(kind === 'verified' ? { is_verified: value } : { account_status: value }) }))
      setNotice(kind === 'verified' ? 'Verification updated.' : 'Account status updated.')
      if (section === 'audit') loadPanel('audit')
    }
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
      <div><span className="eyebrow">VEYRA CONTROL CENTER</span><h1>{isOwner ? 'Owner dashboard' : isAdmin ? 'Admin dashboard' : 'Moderator dashboard'}</h1><p>{isOwner ? 'Full platform oversight, staff appointments and account controls.' : isAdmin ? 'Manage community access and moderation staff while protecting Owner controls.' : 'Review reports, account activity and the staff directory.'}</p></div>
      <div className={`staff-current-role role-pill role-${role}`}>{isOwner ? <Crown size={15}/> : isAdmin ? <ShieldCheck size={15}/> : <Shield size={15}/>}<span>{roleLabels[role] || 'User'}</span></div>
    </div>

    <div className="staff-console-nav-shell"><button className="staff-nav-arrow" type="button" aria-label="Scroll dashboard tabs left" onClick={() => document.querySelector('.staff-console-nav')?.scrollBy({ left: -260, behavior: 'smooth' })}><ChevronLeft size={17}/></button><nav className="staff-console-nav">{visibleSections.map(item => <button key={item.id} type="button" className={section === item.id ? 'active' : ''} onClick={() => setSection(item.id)}><item.icon size={15}/>{item.label}</button>)}</nav><button className="staff-nav-arrow" type="button" aria-label="Scroll dashboard tabs right" onClick={() => document.querySelector('.staff-console-nav')?.scrollBy({ left: 260, behavior: 'smooth' })}><ChevronRight size={17}/></button></div>
    {(isOwner || isAdmin) && <div className="staff-verification-shortcut"><Link to="/staff/verification"><BadgeCheck size={15}/> Review verification requests</Link></div>}

    {error && <div className="staff-message staff-error"><AlertCircle size={16}/>{error}</div>}
    {notice && <div className="staff-message staff-success"><CheckCircle2 size={16}/>{notice}</div>}

    {section === 'overview' && <>
      <div className="staff-stats">{statCards.map(({ label, value, icon: Icon }) => <article className="staff-stat" key={label}><span className="staff-stat-icon"><Icon size={18}/></span><span className="staff-stat-label">{label}</span><strong>{loading ? '—' : value}</strong></article>)}</div>
      <div className="staff-overview-grid">
        <article className="staff-overview-card"><span className="staff-overview-icon"><UserCog size={17}/></span><div><strong>{loading ? '—' : staffTotal}</strong><span>Staff accounts</span></div><small>Owner, Admin and Moderator</small></article>
        <article className="staff-overview-card"><span className="staff-overview-icon"><LockKeyhole size={17}/></span><div><strong>{isOwner ? 'Full access' : isAdmin ? 'Limited staff' : 'Read only'}</strong><span>Your permission level</span></div><small>{isOwner ? 'Only you can appoint or remove Admins.' : isAdmin ? 'You cannot change Admin or Owner roles.' : 'You cannot change roles or account access.'}</small></article>
      </div>
      {isOwner && <section className="staff-role-panel owner-panel"><div className="staff-panel-icon"><Crown size={18}/></div><div><span className="eyebrow">OWNER EXCLUSIVE</span><h2>Admin appointments</h2><p>You are the only account allowed to appoint or remove Admins. Use the account directory below to promote a trusted account to Admin or return an Admin to a lower role.</p></div><span className="staff-exclusive-tag">Owner only</span></section>}
      {isAdmin && <section className="staff-role-panel admin-panel"><div className="staff-panel-icon"><ShieldCheck size={18}/></div><div><span className="eyebrow">ADMIN ACCESS</span><h2>Moderator and member management</h2><p>You can appoint or remove Moderators and manage regular accounts. Admin and Owner roles are protected and can only be changed by the Owner.</p></div></section>}
      {isModerator && <section className="staff-role-panel moderator-panel"><div className="staff-panel-icon"><Eye size={18}/></div><div><span className="eyebrow">MODERATOR ACCESS</span><h2>Staff directory · read only</h2><p>Review accounts and role labels. Email addresses and role-changing controls are hidden from Moderator access.</p></div></section>}
      <div className="staff-section-head"><div><h2>{isModerator ? 'Account directory' : 'User management'}</h2><p>Search accounts, review access levels and manage permitted roles.</p></div><button className="staff-refresh" onClick={() => load(query)} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      <form className="staff-search" onSubmit={event => { event.preventDefault(); load(query) }}><Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder={canSeeEmail ? 'Search username, name or email' : 'Search username or display name'}/><button type="submit">Search</button></form>
      <div className="staff-directory-toolbar"><div className="staff-directory-tabs"><button className={view === 'all' ? 'active' : ''} onClick={() => setView('all')} type="button">All accounts</button><button className={view === 'staff' ? 'active' : ''} onClick={() => setView('staff')} type="button">Staff team</button><button className={view === 'members' ? 'active' : ''} onClick={() => setView('members')} type="button">Members</button></div><span>{loading ? 'Loading…' : `${filteredUsers.length} shown`}</span></div>
      <div className="staff-table-wrap"><table className="staff-table"><thead><tr><th>Account</th>{canSeeEmail && <th>Email</th>}<th>Role badge</th><th>Joined</th>{canManage && <th>Manage role</th>}</tr></thead><tbody>
        {loading ? <tr><td colSpan={(canSeeEmail ? 1 : 0) + (canManage ? 2 : 1) + 2} className="staff-empty">Loading accounts…</td></tr> : filteredUsers.length === 0 ? <tr><td colSpan={5} className="staff-empty">No accounts found.</td></tr> : filteredUsers.map(account => {
          const protectedAccount = account.role === 'owner' || account.id === user?.id || (!isOwner && account.role === 'admin')
          const options = isOwner ? roleOptions : roleOptions.filter(item => item !== 'admin')
          return <tr key={account.id}><td><button type="button" className="staff-user staff-user-open" onClick={() => openUser(account)}><span className="staff-avatar">{account.avatar_url ? <img src={account.avatar_url} alt=""/> : <UserRound size={17}/>}</span><span><strong>{account.display_name || account.username}</strong><small>@{account.username}</small></span></button></td>{canSeeEmail && <td className="staff-email">{account.email || '—'}</td>}<td><span className={`role-pill role-${account.role}`}>{roleLabels[account.role] || account.role}</span></td><td className="staff-date">{new Date(account.created_at).toLocaleDateString()}</td>{canManage && <td>{protectedAccount ? <span className="staff-protected">{account.role === 'owner' ? 'Protected owner' : account.id === user?.id ? 'Your account' : 'Protected admin'}</span> : <select aria-label={`Change role for ${account.username}`} value={account.role} disabled={busyId === account.id} onChange={event => changeRole(account, event.target.value)}>{options.map(option => <option key={option} value={option}>{roleLabels[option]}</option>)}</select>}</td>}</tr>
        })}
      </tbody></table></div>
      <div className="staff-footnote"><Activity size={14}/>{isOwner ? 'Owner controls are exclusive to your account. All role changes are validated by Supabase.' : isAdmin ? 'Admin controls cannot modify the Owner or another Admin.' : 'Moderator access is read-only.'}</div>
    </>}

    {section === 'memberships' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Membership access</h2><p>Review accounts with the Subscribed Member access role. This manages Veyra access status; payment billing and Stripe subscription events are not connected to this panel.</p></div><button className="staff-refresh" onClick={() => load(query)}><RefreshCw size={15}/> Refresh</button></div><div className="staff-stats"><article className="staff-stat"><span className="staff-stat-icon"><Crown size={18}/></span><span className="staff-stat-label">Subscribed members</span><strong>{counts.subscribed_member||0}</strong></article><article className="staff-stat"><span className="staff-stat-icon"><Users size={18}/></span><span className="staff-stat-label">Regular members</span><strong>{(counts.user||0)}</strong></article></div>{loading?<p className="staff-empty">Loading memberships…</p>:<div className="staff-content-list">{users.filter(account=>account.role==='subscribed_member').map(account=><article className="staff-content-item" key={account.id}><div className="staff-avatar">{account.avatar_url?<img src={account.avatar_url} alt=""/>:<UserRound size={17}/>}</div><div className="staff-content-copy"><strong>{account.display_name||account.username}</strong><p>@{account.username}</p><small>Subscribed Member · Joined {new Date(account.created_at).toLocaleDateString()}</small></div>{canManage&&account.id!==user?.id&&<select aria-label={'Membership access for '+account.username} value={account.role} disabled={busyId===account.id} onChange={e=>changeRole(account,e.target.value)}><option value="subscribed_member">Subscribed Member</option><option value="user">Regular User</option></select>}</article>)}</div>}</section>}

    {section === 'content' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Content management</h2><p>Review recent posts, reels, stories and comments. Removal is permanent and recorded in the audit log.</p></div><button className="staff-refresh" onClick={() => loadPanel('content')}><RefreshCw size={15}/> Refresh</button></div><form className="staff-content-search" onSubmit={event=>{event.preventDefault();loadPanel('content')}}><input value={contentSearch} onChange={e=>setContentSearch(e.target.value)} placeholder="Search by username or caption / comment"/><select value={contentType} onChange={e=>setContentType(e.target.value)}><option value="all">All content</option><option value="post">Posts & Reels</option><option value="story">Stories</option><option value="comment">Comments</option></select><button type="submit">Search</button></form>{panelLoading?<p className="staff-empty">Loading content…</p>:contentItems.length===0?<div className="staff-empty-card"><FileText size={22}/><strong>No content found</strong><span>Try another search or content type.</span></div>:<div className="staff-content-list">{contentItems.map(item=><article className="staff-content-item" key={item.content_type+item.content_id}><div className="staff-content-kind">{item.content_type==='post'?(item.media_type==='video'?'Reel':'Post'):item.content_type}</div><div className="staff-content-copy"><strong>@{item.author_username||'unknown'}</strong><p>{item.content_text||'No text content'}</p><small>{new Date(item.created_at).toLocaleString()} · {item.visibility||'—'}</small></div><button className="staff-content-remove" disabled={busyId===item.content_id} onClick={()=>deleteContent(item)}><Trash2 size={15}/> Remove</button></article>)}</div>}</section>}

    {section === 'reports' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Moderation center</h2><p>Review user reports and record moderation outcomes.</p></div><button className="staff-refresh" onClick={() => loadPanel('reports')}><RefreshCw size={15}/> Refresh</button></div><div className="staff-directory-tabs">{['open','reviewing','resolved','dismissed','all'].map(s => <button type="button" className={reportFilter === s ? 'active' : ''} onClick={() => setReportFilter(s)} key={s}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div>{panelLoading ? <p className="staff-empty">Loading reports…</p> : reports.length === 0 ? <div className="staff-empty-card"><Flag size={22}/><strong>No reports in this view</strong><span>Reports submitted by users will appear here.</span></div> : <div className="staff-report-list">{reports.map(report => <article className="staff-report" key={report.id}><div className="staff-report-top"><span className="role-pill">{report.status}</span><small>{new Date(report.created_at).toLocaleString()}</small></div><h3>{report.reason}</h3><p>{report.details || 'No additional details provided.'}</p><div className="staff-report-meta">Reported by @{report.reporter_username || 'deleted account'}{report.target_username ? ` · Account @${report.target_username}` : ''}</div>{report.post_caption && <blockquote>{report.post_caption}</blockquote>}{report.comment_body && <blockquote>{report.comment_body}</blockquote>}<div className="staff-report-actions">{report.status !== 'reviewing' && report.status !== 'resolved' && <button onClick={() => updateReport(report,'reviewing')} disabled={busyId === report.id}>Mark reviewing</button>}{report.status !== 'resolved' && <button onClick={() => updateReport(report,'resolved')} disabled={busyId === report.id}>Resolve</button>}{report.status !== 'dismissed' && <button onClick={() => updateReport(report,'dismissed')} disabled={busyId === report.id}>Dismiss</button>}</div></article>)}</div>}</section>}

    {section === 'activity' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Platform activity</h2><p>Lifetime totals and activity recorded during the last seven days.</p></div><button className="staff-refresh" onClick={() => loadPanel('activity')}><RefreshCw size={15}/> Refresh</button></div>{panelLoading ? <p className="staff-empty">Loading activity…</p> : <div className="staff-activity-grid">{activity.map(item => <article className="staff-activity-card" key={item.metric}><span>{item.metric}</span><strong>{Number(item.total).toLocaleString()}</strong><small>{Number(item.last_7_days).toLocaleString()} in the last 7 days</small></article>)}</div>}</section>}

    {section === 'announcements' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Platform announcements</h2><p>Publish notices for everyone or schedule an end date. Only Owner and Admin can manage announcements.</p></div><button className="staff-refresh" onClick={() => loadPanel('announcements')}><RefreshCw size={15}/> Refresh</button></div>{canManage && <form className="staff-announcement-form" onSubmit={saveAnnouncement}><label>Announcement title<input required maxLength={100} value={announcementForm.title} onChange={e=>setAnnouncementForm(v=>({...v,title:e.target.value}))} placeholder="What's happening on Veyra?"/></label><label>Message<textarea required maxLength={1200} rows={3} value={announcementForm.body} onChange={e=>setAnnouncementForm(v=>({...v,body:e.target.value}))} placeholder="Write an update for the community…"/></label><div className="staff-announcement-fields"><label>Type<select value={announcementForm.severity} onChange={e=>setAnnouncementForm(v=>({...v,severity:e.target.value}))}><option value="info">Information</option><option value="success">Good news</option><option value="warning">Warning</option><option value="critical">Important</option></select></label><label>End date (optional)<input type="datetime-local" value={announcementForm.ends_at} onChange={e=>setAnnouncementForm(v=>({...v,ends_at:e.target.value}))}/></label></div><label className="staff-inline-check"><input type="checkbox" checked={announcementForm.is_published} onChange={e=>setAnnouncementForm(v=>({...v,is_published:e.target.checked}))}/> Publish immediately</label><button className="staff-primary-action" disabled={savingAnnouncement}><Save size={15}/>{savingAnnouncement?'Saving…':'Publish announcement'}</button></form>}{panelLoading?<p className="staff-empty">Loading announcements…</p>:announcements.length===0?<div className="staff-empty-card"><Megaphone size={22}/><strong>No announcements yet</strong><span>Published and draft announcements will appear here.</span></div>:<div className="staff-announcement-list">{announcements.map(item=><article key={item.id} className="staff-announcement-item"><div><span className={'staff-announcement-severity '+item.severity}>{item.severity}</span><strong>{item.title}</strong><p>{item.body}</p><small>{item.is_published?'Published':'Draft'} · {new Date(item.created_at).toLocaleString()}{item.ends_at?' · Ends '+new Date(item.ends_at).toLocaleString():''}</small></div>{canManage&&<button aria-label="Delete announcement" onClick={()=>deleteAnnouncement(item.id)}><Trash2 size={16}/></button>}</article>)}</div>}</section>}

    {section === 'controls' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Platform controls</h2><p>Emergency and feature access switches. These settings are Owner-only and are stored server-side.</p></div><button className="staff-refresh" onClick={() => loadPanel('controls')}><RefreshCw size={15}/> Refresh</button></div>{!isOwner&&<div className="staff-empty-card"><LockKeyhole size={22}/><strong>Owner permission required</strong><span>Only the Owner can change platform-wide controls.</span></div>}{isOwner&&<div className="staff-control-list">{platformSettings.map(item=><article key={item.setting_key} className="staff-control-row"><div><strong>{item.label}</strong><p>{item.description}</p></div><label className="staff-toggle"><input type="checkbox" checked={item.setting_value===true} onChange={e=>changePlatformSetting(item.setting_key,e.target.checked)}/><span/></label></article>)}</div>}</section>}

    {section === 'health' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>System health</h2><p>Live database and content totals from Supabase. This is a lightweight operational check, not infrastructure uptime monitoring.</p></div><button className="staff-refresh" onClick={() => loadPanel('health')}><RefreshCw size={15}/> Refresh</button></div>{panelLoading?<p className="staff-empty">Checking system…</p>:<div className="staff-activity-grid">{healthMetrics.map(item=><article className="staff-activity-card" key={item.metric}><span>{item.metric.replaceAll('_',' ')}</span><strong>{Number(item.total).toLocaleString()}</strong><small>{item.status || 'Database count'}</small></article>)}</div>}</section>}

    {section === 'audit' && <section className="staff-console-section"><div className="staff-section-head"><div><h2>Administrative audit log</h2><p>Role changes and moderation actions recorded by Veyra.</p></div><button className="staff-refresh" onClick={() => loadPanel('audit')}><RefreshCw size={15}/> Refresh</button></div>{panelLoading ? <p className="staff-empty">Loading audit log…</p> : audit.length === 0 ? <div className="staff-empty-card"><ClipboardList size={22}/><strong>No administrative actions yet</strong><span>Recorded role and report status changes will appear here.</span></div> : <div className="staff-audit-list">{audit.map(item => <article key={item.id}><span className="staff-audit-icon"><FileText size={15}/></span><div><strong>{item.action.replaceAll('_',' ')}</strong><small>By @{item.actor_username || 'system'}{item.target_username ? ` · Target @${item.target_username}` : ''}</small></div><time>{new Date(item.created_at).toLocaleString()}</time></article>)}</div>}</section>}

    {selectedUser && <div className="staff-detail-backdrop" onClick={() => setSelectedUser(null)}><section className="staff-user-detail" onClick={event => event.stopPropagation()}><header><div><span className="eyebrow">ACCOUNT DETAILS</span><h2>User overview</h2></div><button aria-label="Close details" onClick={() => setSelectedUser(null)}><X size={18}/></button></header>{detailLoading ? <p className="staff-empty">Loading account…</p> : <><div className="staff-detail-identity">{selectedUser.avatar_url ? <img src={selectedUser.avatar_url} alt=""/> : <span><UserRound size={24}/></span>}<div><strong>{selectedUser.display_name || selectedUser.username}</strong><small>@{selectedUser.username}</small><em className={`role-pill role-${selectedUser.role}`}>{roleLabels[selectedUser.role]}</em></div></div><div className="staff-detail-controls"><div><strong>Verification</strong><span>{selectedUser.is_verified ? 'Verified account' : 'Not verified'}</span></div>{(isOwner || isAdmin) && <button onClick={() => updateUserControl('verified', !selectedUser.is_verified)}>{selectedUser.is_verified ? 'Remove badge' : 'Verify account'}</button>}<div><strong>Account status</strong><span>{selectedUser.account_status || 'active'}</span></div>{(isOwner || isAdmin || isModerator) && selectedUser.role !== 'owner' && <select value={selectedUser.account_status || 'active'} onChange={e => updateUserControl('status',e.target.value)}><option value="active">Active</option><option value="restricted">Restricted</option>{!isModerator && <option value="suspended">Suspended</option>}</select>}</div><div className="staff-detail-stats"><div><strong>{selectedUser.post_count || 0}</strong><span>Posts</span></div><div><strong>{selectedUser.follower_count || 0}</strong><span>Followers</span></div><div><strong>{selectedUser.following_count || 0}</strong><span>Following</span></div></div><div className="staff-detail-meta"><p><CalendarDays size={14}/> Joined {new Date(selectedUser.created_at).toLocaleDateString()}</p>{selectedUser.location && <p>{selectedUser.location}</p>}{selectedUser.website && <p>{selectedUser.website}</p>}{selectedUser.bio && <p>{selectedUser.bio}</p>}</div><h3>Recent posts</h3>{userPosts.length ? userPosts.map(post => <article className="staff-detail-post" key={post.id}><p>{post.caption || 'No caption'}</p><small>{new Date(post.created_at).toLocaleString()} · {post.visibility}</small></article>) : <p className="staff-empty">No posts yet.</p>}</>}</section></div>}
  </section>
}
