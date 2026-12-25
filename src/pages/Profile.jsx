import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Camera, MapPin, Link as LinkIcon, CalendarDays, Grid3X3, UserRound, Settings2, Check, X, ImagePlus, LoaderCircle, Lock, UserPlus, UserCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const fallbackAvatar = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377d7?auto=format&fit=crop&w=240&q=80'
const emptyProfile = { display_name: '', username: '', bio: '', website: '', location: '', avatar_url: '', banner_url: '', is_private: false }

export default function Profile() {
  const { username: routeUsername } = useParams()
  const navigate = useNavigate()
  const { user, profile: myProfile } = useAuth()
  const isOwnRoute = !routeUsername || routeUsername.toLowerCase() === myProfile?.username?.toLowerCase()
  const [profile, setProfile] = useState(null)
  const [counts, setCounts] = useState({ posts: 0, followers: 0, following: 0 })
  const [posts, setPosts] = useState([])
  const [followState, setFollowState] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(emptyProfile)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const avatarInput = useRef(null)
  const bannerInput = useRef(null)

  const loadProfile = useCallback(async () => {
    if (!user || !supabase) return
    setLoading(true); setError('')
    try {
      let query = supabase.from('profiles').select('id,username,display_name,bio,avatar_url,banner_url,website,location,is_private,created_at')
      query = routeUsername ? query.eq('username', routeUsername.toLowerCase()) : query.eq('id', user.id)
      const { data: person, error: profileError } = await query.maybeSingle()
      if (profileError) throw profileError
      if (!person) { setProfile(null); return }
      setProfile(person)
      setDraft({ ...emptyProfile, ...person })
      const [postResult, followerResult, followingResult, followResult] = await Promise.all([
        supabase.from('posts').select('id,caption,created_at').eq('author_id', person.id).order('created_at', { ascending: false }).limit(60),
        supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('followed_id', person.id).eq('status', 'accepted'),
        supabase.from('follows').select('followed_id', { count: 'exact', head: true }).eq('follower_id', person.id).eq('status', 'accepted'),
        person.id === user.id ? Promise.resolve({ data: null }) : supabase.from('follows').select('status').eq('follower_id', user.id).eq('followed_id', person.id).maybeSingle()
      ])
      if (postResult.error) throw postResult.error
      setPosts(postResult.data || [])
      setCounts({ posts: postResult.data?.length || 0, followers: followerResult.count || 0, following: followingResult.count || 0 })
      setFollowState(followResult.data?.status || null)
    } catch (e) { setError(e.message || 'Could not load this profile.') }
    finally { setLoading(false) }
  }, [user?.id, routeUsername])

  useEffect(() => { loadProfile() }, [loadProfile])

  const isOwner = Boolean(user && profile && user.id === profile.id)
  const canSeePosts = !profile?.is_private || isOwner || followState === 'accepted'
  const initials = useMemo(() => (profile?.display_name || profile?.username || 'V').slice(0, 1).toUpperCase(), [profile])

  function changeDraft(key, value) { setDraft(current => ({ ...current, [key]: value })) }

  async function uploadImage(file, kind) {
    if (!file || !profile || !supabase) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Please choose a JPG, PNG or WebP image. GIF files are not supported.'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Images must be 5 MB or smaller.'); return }
    setUploading(kind); setError('')
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `${user.id}/${kind}-${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage.from('profile-media').upload(path, file, { upsert: true, contentType: file.type })
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('profile-media').getPublicUrl(path)
      const field = kind === 'avatar' ? 'avatar_url' : 'banner_url'
      const { error: updateError } = await supabase.from('profiles').update({ [field]: data.publicUrl, updated_at: new Date().toISOString() }).eq('id', user.id)
      if (updateError) throw updateError
      setProfile(current => ({ ...current, [field]: data.publicUrl }))
      setDraft(current => ({ ...current, [field]: data.publicUrl }))
      setNotice(kind === 'avatar' ? 'Profile photo updated.' : 'Cover photo updated.')
    } catch (e) { setError(e.message || 'Image upload failed.') }
    finally { setUploading('') }
  }

  async function saveProfile(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    const username = draft.username.trim().toLowerCase()
    if (!/^[a-z0-9_]{3,30}$/.test(username)) { setError('Username must be 3–30 characters using letters, numbers or underscores.'); setSaving(false); return }
    try {
      const updates = { display_name: draft.display_name.trim(), username, bio: draft.bio.trim(), website: draft.website.trim(), location: draft.location.trim(), is_private: draft.is_private, updated_at: new Date().toISOString() }
      const { error: updateError } = await supabase.from('profiles').update(updates).eq('id', user.id)
      if (updateError) throw updateError
      setProfile(current => ({ ...current, ...updates }))
      setDraft(current => ({ ...current, ...updates }))
      setEditing(false); setNotice('Your profile has been saved.')
      if (username !== myProfile?.username) navigate('/profile/' + username, { replace: true })
      await loadProfile()
    } catch (e) { setError(e.code === '23505' ? 'That username is already taken.' : e.message || 'Could not save your profile.') }
    finally { setSaving(false) }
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
        const { error: insertError } = await supabase.from('follows').insert({ follower_id: user.id, followed_id: profile.id, status })
        if (insertError) throw insertError
        setFollowState(status); if (status === 'accepted') setCounts(c => ({ ...c, followers: c.followers + 1 }))
      }
    } catch (e) { setError(e.message || 'Could not update follow status.') }
  }

  if (loading) return <div className="profile-loading"><LoaderCircle size={22}/> Loading profile…</div>
  if (!profile) return <section className="profile-not-found"><span className="eyebrow">PROFILE NOT FOUND</span><h1>This page isn't available.</h1><p>The account may not exist or may not be visible to you.</p><button className="profile-primary" onClick={() => navigate('/')}>Back to home</button></section>

  return <section className="profile-page">
    <div className="profile-cover" style={profile.banner_url ? { backgroundImage: `linear-gradient(180deg,rgba(0,0,0,.03),rgba(0,0,0,.12)),url("${profile.banner_url}")` } : undefined}>
      {isOwner && <button className="profile-cover-edit" onClick={() => bannerInput.current?.click()} disabled={!!uploading}><Camera size={15}/>{uploading === 'banner' ? 'Uploading…' : 'Edit cover'}</button>}
      <input ref={bannerInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => uploadImage(e.target.files?.[0], 'banner')}/>
    </div>
    <div className="profile-main">
      <div className="profile-identity-row">
        <div className="profile-avatar-wrap">
          <img className="profile-avatar" src={profile.avatar_url || fallbackAvatar} alt={profile.display_name || profile.username} onError={e => { e.currentTarget.src = fallbackAvatar }}/>
          {isOwner && <button className="profile-avatar-edit" aria-label="Change profile photo" onClick={() => avatarInput.current?.click()}><Camera size={15}/></button>}
          <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => uploadImage(e.target.files?.[0], 'avatar')}/>
        </div>
        <div className="profile-actions">
          {isOwner ? <button className="profile-secondary" onClick={() => { setEditing(v => !v); setError('') }}><Settings2 size={15}/>{editing ? 'Close editor' : 'Edit profile'}</button> :
            <button className="profile-primary" onClick={toggleFollow}>{followState === 'accepted' ? <><UserCheck size={15}/> Following</> : followState === 'pending' ? <><Check size={15}/> Requested</> : <><UserPlus size={15}/> Follow</>}</button>}
        </div>
      </div>
      <div className="profile-name-block"><h1>{profile.display_name || profile.username}</h1><span>@{profile.username}</span>{profile.is_private && <span className="profile-private"><Lock size={12}/> Private account</span>}</div>
      <div className="profile-stats">
        <div><strong>{counts.posts}</strong><span>posts</span></div><div><strong>{counts.followers}</strong><span>followers</span></div><div><strong>{counts.following}</strong><span>following</span></div>
      </div>
      {profile.bio && <p className="profile-bio">{profile.bio}</p>}
      <div className="profile-meta">{profile.location && <span><MapPin size={14}/>{profile.location}</span>}{profile.website && <a href={/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`} target="_blank" rel="noreferrer"><LinkIcon size={14}/>{profile.website.replace(/^https?:\/\//i, '')}</a>}<span><CalendarDays size={14}/> Joined {new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span></div>
      {notice && <div className="profile-notice"><Check size={14}/>{notice}</div>}
      {error && <div className="profile-error"><X size={14}/>{error}</div>}
      {editing && isOwner && <form className="profile-edit-card" onSubmit={saveProfile}>
        <div className="profile-edit-heading"><div><span className="eyebrow">YOUR SPACE</span><h2>Edit profile</h2></div><button type="button" className="icon-button" onClick={() => setEditing(false)} aria-label="Close editor"><X size={18}/></button></div>
        <label>Display name<input maxLength="60" value={draft.display_name} onChange={e => changeDraft('display_name', e.target.value)} placeholder="Your name"/></label>
        <label>Username<div className="profile-username-input"><span>@</span><input maxLength="30" value={draft.username} onChange={e => changeDraft('username', e.target.value)} placeholder="username"/></div></label>
        <label>Bio<textarea rows="3" maxLength="160" value={draft.bio} onChange={e => changeDraft('bio', e.target.value)} placeholder="A few words about you…"/></label>
        <div className="profile-edit-two"><label>Location<input maxLength="80" value={draft.location} onChange={e => changeDraft('location', e.target.value)} placeholder="City, country"/></label><label>Website<input maxLength="160" value={draft.website} onChange={e => changeDraft('website', e.target.value)} placeholder="yourwebsite.com"/></label></div>
        <label className="profile-private-toggle"><input type="checkbox" checked={!!draft.is_private} onChange={e => changeDraft('is_private', e.target.checked)}/><span><strong>Private account</strong><small>Only accepted followers can see your posts.</small></span></label>
        <div className="profile-edit-footer"><span>{draft.bio.length}/160</span><button type="submit" className="profile-primary" disabled={saving}>{saving ? 'Saving…' : <><Check size={15}/> Save changes</>}</button></div>
      </form>}
      <div className="profile-posts-heading"><span><Grid3X3 size={16}/> POSTS</span></div>
      {!canSeePosts ? <div className="profile-private-empty"><Lock size={24}/><h3>This account is private</h3><p>Follow this account to see their photos and posts.</p></div> : posts.length ? <div className="profile-post-grid">{posts.map(post => <article className="profile-post-tile" key={post.id}><div className="profile-post-tile-art"><ImagePlus size={25}/></div><p>{post.caption || 'Shared on Veyra'}</p><small>{new Date(post.created_at).toLocaleDateString()}</small></article>)}</div> : <div className="profile-empty"><div><Grid3X3 size={23}/></div><h3>No posts yet</h3><p>{isOwner ? 'When you share something, it will appear here.' : 'This account has not shared any posts yet.'}</p></div>}
    </div>
  </section>
}
