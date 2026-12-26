import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Camera, MapPin, Link as LinkIcon, CalendarDays, Grid3X3, Settings2, Check, X, LoaderCircle, Lock, UserPlus, UserCheck, Users, MessageCircle, Image as ImageIcon, Heart, Bookmark, AtSign, Pin, Plus, Trash2, Eye, Shield, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const fallbackAvatar = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377d7?auto=format&fit=crop&w=240&q=80'
const emptyProfile = { display_name: '', username: '', bio: '', website: '', location: '', avatar_url: '', banner_url: '', is_private: false, show_activity_status: false, allow_mentions: 'everyone', allow_tags: 'everyone', allow_comments: 'everyone' }
const tabs = [
  { id: 'posts', label: 'Posts', icon: Grid3X3 },
  { id: 'replies', label: 'Replies', icon: MessageCircle },
  { id: 'media', label: 'Media', icon: ImageIcon },
  { id: 'liked', label: 'Liked', icon: Heart },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'tagged', label: 'Tagged', icon: AtSign }
]

export default function Profile() {
  const { username: routeUsername } = useParams()
  const navigate = useNavigate()
  const { user, profile: myProfile } = useAuth()
  const isOwnRoute = !routeUsername || routeUsername.toLowerCase() === myProfile?.username?.toLowerCase()
  const [profile, setProfile] = useState(null)
  const [counts, setCounts] = useState({ posts: 0, followers: 0, following: 0 })
  const [posts, setPosts] = useState([])
  const [tab, setTab] = useState('posts')
  const [followState, setFollowState] = useState(null)
  const [profileFollowsViewer,setProfileFollowsViewer] = useState(false)
  const [loading, setLoading] = useState(true)
  const [tabLoading, setTabLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(emptyProfile)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [socialList, setSocialList] = useState(null)
  const [socialUsers, setSocialUsers] = useState([])
  const [socialLoading, setSocialLoading] = useState(false)
  const [pins, setPins] = useState([])
  const [highlights, setHighlights] = useState([])
  const [highlightTitle, setHighlightTitle] = useState('')
  const [showHighlightForm, setShowHighlightForm] = useState(false)
  const [activeHighlight, setActiveHighlight] = useState(null)
  const avatarInput = useRef(null)
  const bannerInput = useRef(null)
  const highlightInput = useRef(null)

  const loadProfile = useCallback(async () => {
    if (!user || !supabase) return
    setLoading(true); setError('')
    try {
      let query = supabase.from('profiles').select('id,username,display_name,bio,avatar_url,banner_url,website,location,is_private,show_activity_status,allow_mentions,allow_tags,allow_comments,is_verified,account_status,created_at')
      query = routeUsername ? query.eq('username', routeUsername.toLowerCase()) : query.eq('id', user.id)
      const { data: person, error: profileError } = await query.maybeSingle()
      if (profileError) throw profileError
      if (!person) { setProfile(null); return }
      setProfile(person)
      setDraft({ ...emptyProfile, ...person })
      const [postResult, followerResult, followingResult, followResult, reverseFollowResult, pinResult, highlightResult] = await Promise.all([
        supabase.from('posts').select('id,caption,created_at').eq('author_id', person.id).order('created_at', { ascending: false }).limit(60),
        supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('followed_id', person.id).eq('status', 'accepted'),
        supabase.from('follows').select('followed_id', { count: 'exact', head: true }).eq('follower_id', person.id).eq('status', 'accepted'),
        person.id === user.id ? Promise.resolve({ data: null }) : supabase.from('follows').select('status').eq('follower_id', user.id).eq('followed_id', person.id).maybeSingle(),
        person.id === user.id ? Promise.resolve({ data: null }) : supabase.from('follows').select('status').eq('follower_id', person.id).eq('followed_id', user.id).maybeSingle(),
        supabase.from('profile_pins').select('post_id,position').eq('profile_id', person.id).order('position'),
        supabase.from('profile_highlights').select('id,title,image_url,created_at').eq('profile_id', person.id).order('created_at', { ascending: false })
      ])
      if (postResult.error) throw postResult.error
      setPosts(postResult.data || [])
      setCounts({ posts: postResult.data?.length || 0, followers: followerResult.count || 0, following: followingResult.count || 0 })
      setFollowState(followResult.data?.status || null)
      setProfileFollowsViewer(Boolean(reverseFollowResult.data))
      setPins(pinResult.data || [])
      setHighlights(highlightResult.data || [])
    } catch (e) { setError(e.message || 'Could not load this profile.') }
    finally { setLoading(false) }
  }, [user?.id, routeUsername])

  useEffect(() => { loadProfile() }, [loadProfile])

  const isOwner = Boolean(user && profile && user.id === profile.id)
  const canSeePosts = !profile?.is_private || isOwner || followState === 'accepted'
  const canSeeSocialLists = !profile?.is_private || isOwner || followState === 'accepted'
  const initials = useMemo(() => (profile?.display_name || profile?.username || 'V').slice(0, 1).toUpperCase(), [profile])

  function changeDraft(key, value) { setDraft(current => ({ ...current, [key]: value })) }

  const loadTab = useCallback(async (nextTab) => {
    if (!profile || !user || !supabase || !canSeePosts) return
    setTabLoading(true); setError('')
    try {
      let rows = []
      if (nextTab === 'posts') {
        const { data, error: e } = await supabase.from('posts').select('id,caption,created_at,post_media(id,storage_path,media_type,position)').eq('author_id', profile.id).order('created_at', { ascending: false }).limit(60)
        if (e) throw e
        rows = data || []
      } else if (nextTab === 'replies') {
        const { data, error: e } = await supabase.from('comments').select('id,body,created_at,post_id,posts(id,caption,post_media(id,storage_path,media_type,position))').eq('author_id', profile.id).order('created_at', { ascending: false }).limit(60)
        if (e) throw e
        rows = data || []
      } else if (nextTab === 'media') {
        const { data, error: e } = await supabase.from('posts').select('id,caption,created_at,post_media(id,storage_path,media_type,position)').eq('author_id', profile.id).order('created_at', { ascending: false }).limit(60)
        if (e) throw e
        rows = (data || []).filter(p => (p.post_media || []).length)
      } else if (nextTab === 'liked') {
        const { data, error: e } = await supabase.from('likes').select('post_id,posts(id,caption,created_at,author_id,post_media(id,storage_path,media_type,position))').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(60)
        if (e) throw e
        rows = (data || []).map(x => x.posts).filter(Boolean)
      } else if (nextTab === 'saved') {
        if (!isOwner) { rows = []; }
        else {
          const { data, error: e } = await supabase.from('saved_posts').select('post_id,posts(id,caption,created_at,author_id,post_media(id,storage_path,media_type,position))').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(60)
          if (e) throw e
          rows = (data || []).map(x => x.posts).filter(Boolean)
        }
      } else if (nextTab === 'tagged') {
        const { data, error: e } = await supabase.from('post_tags').select('post_id,posts(id,caption,created_at,author_id)').eq('tagged_user_id', profile.id).order('created_at', { ascending: false }).limit(60)
        if (e) throw e
        rows = (data || []).map(x => x.posts).filter(Boolean)
      }
      rows = await Promise.all((rows || []).map(async row => { const postRow = row.posts || row; const mediaItem = (postRow.post_media || [])[0]; if (!mediaItem) return { ...row, preview_url: '' }; const { data: signed, error: signedError } = await supabase.storage.from('post-media').createSignedUrl(mediaItem.storage_path, 1800); return { ...row, preview_url: signedError ? '' : signed.signedUrl, preview_type: mediaItem.media_type } }))
      setPosts(rows)
    } catch (e) { setError(e.message || 'Could not load this section.') }
    finally { setTabLoading(false) }
  }, [profile?.id, user?.id, canSeePosts, isOwner])

  useEffect(() => { if (profile) loadTab(tab) }, [profile?.id, tab, loadTab])

  async function uploadImage(file, kind) {
    if (!file || !profile || !supabase) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Please choose a JPG, PNG or WebP image. GIF files are not supported.'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Images must be 5 MB or smaller.'); return }
    setUploading(kind); setError('')
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = user.id + '/' + kind + '-' + Date.now() + '.' + ext
      const { error: uploadError } = await supabase.storage.from('profile-media').upload(path, file, { upsert: true, contentType: file.type })
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('profile-media').getPublicUrl(path)
      if (kind === 'highlight') {
        const { data: item, error: insertError } = await supabase.from('profile_highlights').insert({ profile_id: user.id, title: (highlightTitle.trim() || 'Highlight').slice(0, 30), image_url: data.publicUrl }).select('id,title,image_url,created_at').single()
        if (insertError) throw insertError
        setHighlights(current => [item, ...current]); setHighlightTitle(''); setShowHighlightForm(false); setNotice('Highlight added.')
      } else {
        const field = kind === 'avatar' ? 'avatar_url' : 'banner_url'
        const { error: updateError } = await supabase.from('profiles').update({ [field]: data.publicUrl, updated_at: new Date().toISOString() }).eq('id', user.id)
        if (updateError) throw updateError
        setProfile(current => ({ ...current, [field]: data.publicUrl }))
        setDraft(current => ({ ...current, [field]: data.publicUrl }))
        setNotice(kind === 'avatar' ? 'Profile photo updated.' : 'Cover photo updated.')
      }
    } catch (e) { setError(e.message || 'Image upload failed.') }
    finally { setUploading(''); if (kind === 'highlight' && highlightInput.current) highlightInput.current.value = '' }
  }

  async function saveProfile(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    const username = draft.username.trim().toLowerCase()
    if (!/^[a-z0-9_]{3,30}$/.test(username)) { setError('Username must be 3–30 characters using letters, numbers or underscores.'); setSaving(false); return }
    try {
      const updates = { display_name: draft.display_name.trim(), username, bio: draft.bio.trim(), website: draft.website.trim(), location: draft.location.trim(), is_private: draft.is_private, show_activity_status: draft.show_activity_status, allow_mentions: draft.allow_mentions, allow_tags: draft.allow_tags, allow_comments: draft.allow_comments, updated_at: new Date().toISOString() }
      const { error: updateError } = await supabase.from('profiles').update(updates).eq('id', user.id)
      if (updateError) throw updateError
      setProfile(current => ({ ...current, ...updates }))
      setDraft(current => ({ ...current, ...updates }))
      setEditing(false); setNotice('Your profile and privacy settings have been saved.')
      if (username !== myProfile?.username) navigate('/profile/' + username, { replace: true })
      await loadProfile()
    } catch (e) { setError(e.code === '23505' ? 'That username is already taken.' : e.message || 'Could not save your profile.') }
    finally { setSaving(false) }
  }

  async function openDirectMessage() {
    if (!profile || !user) return
    try {
      navigate('/messages?to='+profile.id)
    } catch(e) { setError(e.message || 'Messaging is not available yet.') }
  }

  async function toggleFollow() {
    if (!profile || !user || isOwner) return
    setError(''); setNotice('')
    try {
      if (followState) {
        const { error: deleteError } = await supabase.from('follows').delete().eq('follower_id', user.id).eq('followed_id', profile.id)
        if (deleteError) throw deleteError
        setFollowState(null); setCounts(c => ({ ...c, followers: Math.max(0, c.followers - (followState === 'accepted' ? 1 : 0)) }))
      } else {
        const status = profile.is_private ? 'pending' : 'accepted'
        const { error: insertError } = await supabase.rpc('request_veyra_follow', { p_followed_id: profile.id })
        if (insertError) throw insertError
        setFollowState(status); if (status === 'accepted') setCounts(c => ({ ...c, followers: c.followers + 1 }))
      }
    } catch (e) { setError(e.message || 'Could not update follow status.') }
  }

  async function openSocialList(kind) {
    if (!canSeeSocialLists) return
    setSocialList(kind); setSocialUsers([]); setSocialLoading(true)
    try {
      const key = kind === 'followers' ? 'follower_id' : 'followed_id'
      const { data, error: e } = await supabase.from('follows').select('follower_id,followed_id').eq(kind === 'followers' ? 'followed_id' : 'follower_id', profile.id).eq('status', 'accepted').limit(200)
      if (e) throw e
      const ids = (data || []).map(x => x[key]).filter(Boolean)
      if (ids.length) {
        const { data: people, error: pError } = await supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', ids)
        if (pError) throw pError
        setSocialUsers(people || [])
      }
    } catch (e) { setError(e.message || 'Could not load this list.') }
    finally { setSocialLoading(false) }
  }

  async function togglePin(postId) {
    if (!isOwner) return
    const exists = pins.some(x => x.post_id === postId)
    try {
      if (exists) {
        const { error: e } = await supabase.from('profile_pins').delete().eq('profile_id', user.id).eq('post_id', postId)
        if (e) throw e
        const remaining = pins.filter(x => x.post_id !== postId)
        for (let i = 0; i < remaining.length; i++) {
          const { error: reorderError } = await supabase.from('profile_pins').update({ position: i }).eq('profile_id', user.id).eq('post_id', remaining[i].post_id)
          if (reorderError) throw reorderError
        }
        setPins(remaining.map((item, index) => ({ ...item, position: index })))
        setNotice('Post unpinned.')
      } else {
        if (pins.length >= 3) { setError('You can pin up to 3 posts. Unpin one first.'); return }
        const usedPositions = pins.map(item => item.position)
        const nextPosition = [0, 1, 2].find(position => !usedPositions.includes(position))
        const { error: e } = await supabase.from('profile_pins').insert({ profile_id: user.id, post_id: postId, position: nextPosition })
        if (e) throw e
        setPins(current => [...current, { post_id: postId, position: current.length }])
        setNotice('Post pinned to your profile.')
      }
    } catch (e) { setError(e.message || 'Could not update pinned posts.') }
  }

  async function deleteHighlight(id) {
    const { error: e } = await supabase.from('profile_highlights').delete().eq('id', id).eq('profile_id', user.id)
    if (e) setError(e.message)
    else { setHighlights(current => current.filter(x => x.id !== id)); setActiveHighlight(null) }
  }

  if (loading) return <div className="profile-loading"><LoaderCircle size={22}/> Loading profile…</div>
  if (!profile) return <section className="profile-not-found"><span className="eyebrow">PROFILE NOT FOUND</span><h1>This page isn't available.</h1><p>The account may not exist or may not be visible to you.</p><button className="profile-primary" onClick={() => navigate('/')}>Back to home</button></section>

  const shownPosts = tab === 'posts' && pins.length ? [...posts].sort((a, b) => Number(pins.some(p => p.post_id === b.id)) - Number(pins.some(p => p.post_id === a.id))) : posts

  return <section className="profile-page">
    <div className="profile-cover" style={profile.banner_url ? { backgroundImage: 'linear-gradient(180deg,rgba(0,0,0,.03),rgba(0,0,0,.12)),url("' + profile.banner_url + '")' } : undefined}>
      {isOwner && <button className="profile-cover-edit" onClick={() => bannerInput.current?.click()} disabled={!!uploading}><Camera size={15}/>{uploading === 'banner' ? 'Uploading…' : 'Edit cover'}</button>}
      <input ref={bannerInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => uploadImage(e.target.files?.[0], 'banner')}/>
    </div>
    <div className="profile-main">
      <div className="profile-identity-row">
        <div className="profile-avatar-wrap"><img className="profile-avatar" src={profile.avatar_url || fallbackAvatar} alt={profile.display_name || profile.username} onError={e => { e.currentTarget.src = fallbackAvatar }}/>{isOwner && <button className="profile-avatar-edit" aria-label="Change profile photo" onClick={() => avatarInput.current?.click()}><Camera size={15}/></button>}<input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => uploadImage(e.target.files?.[0], 'avatar')}/></div>
        <div className="profile-actions">{isOwner ? <button className="profile-secondary" onClick={() => { setEditing(v => !v); setError('') }}><Settings2 size={15}/>{editing ? 'Close editor' : 'Edit profile'}</button> : <><button className="profile-primary" onClick={toggleFollow}>{followState === 'accepted' ? <><UserCheck size={15}/> Following</> : followState === 'pending' ? <><Check size={15}/> Requested</> : profileFollowsViewer ? <><UserPlus size={15}/> Follow back</> : <><UserPlus size={15}/> Follow</>}</button><button className="profile-secondary" onClick={openDirectMessage}><MessageCircle size={15}/> Message</button></>}</div>
      </div>
      <div className="profile-name-block"><h1>{profile.display_name || profile.username}{profile.is_verified && <span className="profile-verified-badge" title="Verified account">✓</span>}</h1><span>@{profile.username}</span>{profile.is_private && <span className="profile-private"><Lock size={12}/> Private account</span>}</div>
      <div className="profile-stats"><div><strong>{counts.posts}</strong><span>posts</span></div>{canSeeSocialLists ? <><button onClick={() => openSocialList('followers')}><strong>{counts.followers}</strong><span>followers</span></button><button onClick={() => openSocialList('following')}><strong>{counts.following}</strong><span>following</span></button></> : <><div className="profile-private-stat" title="Accept this follow request to reveal the list"><strong>{counts.followers}</strong><span>followers <Lock size={11}/></span></div><div className="profile-private-stat" title="Accept this follow request to reveal the list"><strong>{counts.following}</strong><span>following <Lock size={11}/></span></div></>}</div>
      {profile.bio && <p className="profile-bio">{profile.bio}</p>}
      <div className="profile-meta">{profile.location && <span><MapPin size={14}/>{profile.location}</span>}{profile.website && <a href={/^https?:\/\//i.test(profile.website) ? profile.website : 'https://' + profile.website} target="_blank" rel="noreferrer"><LinkIcon size={14}/>{profile.website.replace(/^https?:\/\//i, '')}</a>}<span><CalendarDays size={14}/> Joined {new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span></div>
      {notice && <div className="profile-notice"><Check size={14}/>{notice}</div>}{error && <div className="profile-error"><X size={14}/>{error}</div>}
      {highlights.length > 0 || isOwner ? <div className="profile-highlights"><div className="profile-highlights-head"><span>STORY HIGHLIGHTS</span>{isOwner && <button onClick={() => setShowHighlightForm(v => !v)}><Plus size={14}/> Add</button>}</div><div className="profile-highlight-list">{highlights.map(item => <div className="profile-highlight" key={item.id}><button onClick={() => setActiveHighlight(item)}><img src={item.image_url} alt=""/><span>{item.title}</span></button>{isOwner && <button className="profile-highlight-delete" aria-label="Delete highlight" onClick={() => deleteHighlight(item.id)}><X size={12}/></button>}</div>)}</div>{showHighlightForm && <div className="profile-highlight-form"><input value={highlightTitle} onChange={e => setHighlightTitle(e.target.value)} maxLength={30} placeholder="Highlight name"/><button className="profile-primary" onClick={() => highlightInput.current?.click()} disabled={!!uploading}>{uploading === 'highlight' ? 'Uploading…' : 'Choose image'}</button><input ref={highlightInput} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e.target.files?.[0], 'highlight')}/><small>JPG, PNG or WebP · up to 5 MB</small></div>}</div> : null}
      {editing && isOwner && <form className="profile-edit-card" onSubmit={saveProfile}>
        <div className="profile-edit-heading"><div><span className="eyebrow">YOUR SPACE</span><h2>Edit profile & privacy</h2></div><button type="button" className="icon-button" onClick={() => setEditing(false)} aria-label="Close editor"><X size={18}/></button></div>
        <label>Display name<input maxLength="60" value={draft.display_name} onChange={e => changeDraft('display_name', e.target.value)} placeholder="Your name"/></label>
        <label>Username<div className="profile-username-input"><span>@</span><input maxLength="30" value={draft.username} onChange={e => changeDraft('username', e.target.value)} placeholder="username"/></div></label>
        <label>Bio<textarea rows="3" maxLength="160" value={draft.bio} onChange={e => changeDraft('bio', e.target.value)} placeholder="A few words about you…"/></label>
        <div className="profile-edit-two"><label>Location<input maxLength="80" value={draft.location} onChange={e => changeDraft('location', e.target.value)} placeholder="City, country"/></label><label>Website<input maxLength="160" value={draft.website} onChange={e => changeDraft('website', e.target.value)} placeholder="yourwebsite.com"/></label></div>
        <div className="profile-privacy-section"><h3><Shield size={15}/> Privacy & visibility</h3>
          <label className="profile-private-toggle"><input type="checkbox" checked={!!draft.is_private} onChange={e => changeDraft('is_private', e.target.checked)}/><span><strong>Private account</strong><small>Only accepted followers can see your posts.</small></span></label>
          <label className="profile-private-toggle"><input type="checkbox" checked={!!draft.show_activity_status} onChange={e => changeDraft('show_activity_status', e.target.checked)}/><span><strong>Show activity status</strong><small>Allow people to see when you're active.</small></span></label>
          <label>Who can mention you<select value={draft.allow_mentions} onChange={e => changeDraft('allow_mentions', e.target.value)}><option value="everyone">Everyone</option><option value="followers">People you follow</option><option value="none">Nobody</option></select></label>
          <label>Who can tag you<select value={draft.allow_tags} onChange={e => changeDraft('allow_tags', e.target.value)}><option value="everyone">Everyone</option><option value="followers">Followers</option><option value="none">Nobody</option></select></label>
          <label>Who can comment on your posts<select value={draft.allow_comments} onChange={e => changeDraft('allow_comments', e.target.value)}><option value="everyone">Everyone</option><option value="followers">Followers</option><option value="none">Nobody</option></select></label>
        </div>
        <div className="profile-edit-footer"><span>{draft.bio.length}/160</span><button type="submit" className="profile-primary" disabled={saving}>{saving ? 'Saving…' : <><Check size={15}/> Save changes</>}</button></div>
      </form>}
      {!canSeePosts ? <div className="profile-private-empty"><Lock size={24}/><h3>This account is private</h3><p>Follow this account to see their photos and posts.</p>{followState === 'pending' && <small>Your follow request is waiting for approval.</small>}</div> : <>
        <div className="profile-tab-bar">{tabs.filter(item => (!['liked', 'saved'].includes(item.id) || isOwner)).map(item => { const Icon = item.icon; return <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><Icon size={15}/><span>{item.label}</span></button> })}</div>
        {tabLoading ? <div className="profile-empty"><LoaderCircle size={22}/><p>Loading…</p></div> : shownPosts.length ? <div className="profile-post-grid">{shownPosts.map(post => { const isPost = !!post.caption || !!post.author_id; const text = post.body || post.caption || 'Shared on Veyra'; const postId = post.id || post.post_id; return <article className="profile-post-tile" key={postId} role="button" tabIndex={0} onClick={() => navigate('/post/'+postId)} onKeyDown={e => {if(e.key==='Enter'||e.key===' '){e.preventDefault();navigate('/post/'+postId)}}}><div className="profile-post-tile-art">{post.preview_url ? (post.preview_type==='video'?<div className="profile-tile-video"><img src={post.preview_url} alt="Post preview"/><span>▶</span></div>:<img className="profile-tile-media" src={post.preview_url} alt="Post" loading="lazy"/>) : (tab === 'replies' ? <MessageCircle size={25}/> : tab === 'liked' ? <Heart size={25}/> : tab === 'saved' ? <Bookmark size={25}/> : tab === 'tagged' ? <AtSign size={25}/> : <Grid3X3 size={25}/>)}</div><p>{text}</p><small>{post.created_at ? new Date(post.created_at).toLocaleDateString() : ''}</small>{isOwner && tab === 'posts' && <button className="profile-pin-button" onClick={e => {e.stopPropagation();togglePin(post.id)}}>{pins.some(x => x.post_id === post.id) ? <><Pin size={12}/> Unpin</> : <><Pin size={12}/> Pin</>}</button>}</article> })}</div> : <div className="profile-empty"><div><Grid3X3 size={23}/></div><h3>{tab === 'posts' ? 'No posts yet' : 'Nothing here yet'}</h3><p>{tab === 'saved' && !isOwner ? 'Saved posts are only visible to the account owner.' : 'Content in this section will appear here.'}</p></div>}
      </>}
    </div>
    {socialList && <div className="profile-modal-backdrop" onClick={() => setSocialList(null)}><section className="profile-social-modal" onClick={e => e.stopPropagation()}><header><h2>{socialList === 'followers' ? 'Followers' : 'Following'}</h2><button onClick={() => setSocialList(null)}><X size={18}/></button></header>{socialLoading ? <div className="profile-modal-empty"><LoaderCircle size={20}/> Loading…</div> : socialUsers.length ? socialUsers.map(person => <button className="profile-social-user" key={person.id} onClick={() => { setSocialList(null); navigate('/profile/' + person.username) }}><img src={person.avatar_url || fallbackAvatar} alt=""/><span><strong>{person.display_name || person.username}</strong><small>@{person.username}</small></span><ChevronRight size={16}/></button>) : <div className="profile-modal-empty"><Users size={22}/>No {socialList} yet.</div>}</section></div>}
    {activeHighlight && <div className="profile-modal-backdrop" onClick={() => setActiveHighlight(null)}><section className="profile-highlight-viewer" onClick={e => e.stopPropagation()}><button onClick={() => setActiveHighlight(null)}><X size={20}/></button><img src={activeHighlight.image_url} alt={activeHighlight.title}/><strong>{activeHighlight.title}</strong></section></div>}
  </section>
}
