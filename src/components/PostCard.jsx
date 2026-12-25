import { useState } from 'react'
import { Heart, MessageCircle, Send, Bookmark, MoreHorizontal, Flag } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
export default function PostCard({ post }) {
  const [liked, setLiked] = useState(false)
  const [saved, setSaved] = useState(false)
  const { user } = useAuth()
  const [reporting, setReporting] = useState(false)
  const [reportNotice, setReportNotice] = useState('')
  async function reportPost() {
    if (!user || !/^[0-9a-f-]{36}$/i.test(String(post.id))) return
    const reason = window.prompt('Why are you reporting this post? (spam, harassment, inappropriate content, other)')
    if (!reason) return
    setReporting(true); setReportNotice('')
    const { error } = await supabase.rpc('submit_veyra_report', { p_reason: reason.slice(0,80), p_details: '', p_post_id: post.id })
    setReportNotice(error ? error.message : 'Report submitted to the moderation team.')
    setReporting(false)
  }
  return <article className="post-card">
    <header className="post-header">
      <img className="avatar" src={post.avatar} alt="" loading="lazy"/>
      <div className="post-author"><strong>{post.user}</strong><small>{post.location}</small></div>
      <div className="post-more-actions"><button className="icon-button" type="button" aria-label="More options"><MoreHorizontal size={21}/></button>{/^[0-9a-f-]{36}$/i.test(String(post.id)) && <button className="icon-button" type="button" aria-label="Report post" onClick={reportPost} disabled={reporting}><Flag size={17}/></button>}</div>
    </header>
    <img className="post-image" src={post.image} alt={post.user + "'s shared photo"} loading="lazy"/>
    <div className="post-actions">
      <div className="action-group">
        <button className={`icon-button ${liked ? 'liked' : ''}`} onClick={() => setLiked(!liked)} type="button" aria-label="Like"><Heart size={23} fill={liked ? 'currentColor' : 'none'}/></button>
        <button className="icon-button" type="button" aria-label="Comment"><MessageCircle size={23}/></button>
        <button className="icon-button" type="button" aria-label="Share"><Send size={22}/></button>
      </div>
      <button className={`icon-button ${saved ? 'saved' : ''}`} onClick={() => setSaved(!saved)} type="button" aria-label="Save"><Bookmark size={22} fill={saved ? 'currentColor' : 'none'}/></button>
    </div>
    <div className="post-copy">{reportNotice && <small className="post-report-notice">{reportNotice}</small>}<strong>{post.likes} likes</strong><p><strong>{post.user}</strong> {post.caption}</p><button className="muted-button">View all {post.comments} comments</button><small>{post.time}</small></div>
  </article>
}