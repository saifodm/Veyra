import { useState } from 'react'
import { Heart, MessageCircle, Send, Bookmark, MoreHorizontal } from 'lucide-react'
export default function PostCard({ post }) {
  const [liked, setLiked] = useState(false)
  const [saved, setSaved] = useState(false)
  return <article className="post-card">
    <header className="post-header">
      <img className="avatar" src={post.avatar} alt="" loading="lazy"/>
      <div className="post-author"><strong>{post.user}</strong><small>{post.location}</small></div>
      <button className="icon-button" type="button" aria-label="More options"><MoreHorizontal size={21}/></button>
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
    <div className="post-copy"><strong>{post.likes} likes</strong><p><strong>{post.user}</strong> {post.caption}</p><button className="muted-button">View all {post.comments} comments</button><small>{post.time}</small></div>
  </article>
}