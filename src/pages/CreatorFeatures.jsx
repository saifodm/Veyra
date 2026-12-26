import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BarChart3, BadgeCheck, Shield, Users, UserPlus, UserMinus, Upload, Play, Heart, MessageCircle, Eye, Lock, X, CheckCircle2, AlertCircle, RefreshCw, Film, Image as ImageIcon, MoreHorizontal, Pencil, Trash2, MapPin, Hash } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

function Shell({ eyebrow, title, description, children }) {
  return <section className="platform-page creator-feature-page"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="platform-subtitle">{description}</p>{children}</section>
}

export function CreatorDashboard() {
  const [days,setDays]=useState(30),[stats,setStats]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('')
  async function load(){setLoading(true);const {data,error:e}=await supabase.rpc('get_veyra_creator_insights',{p_days:days});if(e)setError(e.message);else{setStats(data?.[0]||null);setError('')}setLoading(false)}
  useEffect(()=>{load()},[days])
  const cards=[['Posts',stats?.total_posts,Film],['Likes',stats?.total_likes,Heart],['Comments',stats?.total_comments,MessageCircle],['Views',stats?.total_views,Eye],['Followers',stats?.total_followers,Users]]
  return <Shell eyebrow="CREATOR STUDIO" title="Creator dashboard" description="Understand how your content is performing and grow your audience.">
    <div className="creator-toolbar"><span>Performance period</span><select value={days} onChange={e=>setDays(Number(e.target.value))}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select><button onClick={load} aria-label="Refresh insights"><RefreshCw size={15}/></button></div>
    {error&&<p className="platform-error">{error}</p>}
    <div className="creator-stat-grid">{cards.map(([label,value,Icon])=><article className="creator-stat-card" key={label}><span><Icon size={17}/></span><small>{label}</small><strong>{loading?'—':Number(value||0).toLocaleString()}</strong></article>)}</div>
    <div className="creator-info-card"><BarChart3 size={20}/><div><strong>Creator insights</strong><p>Views are counted when signed-in members open supported Veyra video content. This dashboard reports real database totals, not estimated reach.</p></div></div>
    <div className="creator-shortcuts"><Link to="/reels">Explore Reels</Link><Link to="/insights">Post insights</Link><Link to="/verification">Request verification</Link></div>
  </Shell>
}

export function PostInsightsPage() {
  const {user}=useAuth()
  const [posts,setPosts]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
  useEffect(()=>{let alive=true;async function load(){const {data,error:e}=await supabase.from('posts').select('id,caption,created_at,post_media(media_type)').eq('author_id',user.id).order('created_at',{ascending:false}).limit(50);if(!alive)return;if(e)setError(e.message);else{const ids=(data||[]).map(p=>p.id);let counts={};if(ids.length){const {data:views,error:ve}=await supabase.from('post_views').select('post_id').in('post_id',ids);if(ve)setError(ve.message);else counts=(views||[]).reduce((a,v)=>(a[v.post_id]=(a[v.post_id]||0)+1,a),{})}setPosts((data||[]).map(p=>({...p,views:counts[p.id]||0})))}setLoading(false)}load();return()=>{alive=false}},[user?.id])
  return <Shell eyebrow="CONTENT PERFORMANCE" title="Post insights" description="Review view counts for your recent posts and video content.">
    {error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Loading post insights…</p>:posts.length===0?<p className="platform-empty">Your published posts will appear here.</p>:<div className="creator-post-list">{posts.map(post=><article key={post.id}><div><strong>{post.caption||'Untitled post'}</strong><small>{new Date(post.created_at).toLocaleDateString()} · {(post.post_media||[]).map(m=>m.media_type).join(', ')||'Text post'}</small></div><span><Eye size={15}/>{post.views.toLocaleString()}</span></article>)}</div>}
  </Shell>
}

export function CreatePostPage() {
  const {user,profile}=useAuth()
  const navigate=useNavigate()
  const [caption,setCaption]=useState('')
  const [hashtags,setHashtags]=useState('')
  const [hashtagSuggestions,setHashtagSuggestions]=useState([])
  const [showHashtagSuggestions,setShowHashtagSuggestions]=useState(false)
  const [location,setLocation]=useState('')
  const [visibility,setVisibility]=useState('public')
  const [file,setFile]=useState(null)
  const [preview,setPreview]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{if(!file){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file])
  const hashtagPrefix=hashtags.split(/[\\s,]+/).pop()?.replace(/^#/,'').toLowerCase()||''
  useEffect(()=>{let active=true;if(!hashtagPrefix){setHashtagSuggestions([]);return}const timer=setTimeout(async()=>{const {data,error}=await supabase.from('posts').select('hashtags').limit(1000);if(!active||error)return;const counts=new Map();(data||[]).forEach(row=>(row.hashtags||[]).forEach(tag=>{const key=String(tag).toLowerCase();if(key.startsWith(hashtagPrefix))counts.set(key,(counts.get(key)||0)+1)}));setHashtagSuggestions([...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,8).map(([tag,count])=>({tag,count})))},180);return()=>{active=false;clearTimeout(timer)}},[hashtagPrefix])
  function chooseHashtag(tag){const parts=hashtags.split(/([\\s,]+)/);let index=parts.length-1;while(index>=0&&/^[\\s,]+$/.test(parts[index]))index--;parts[index]='#'+tag;setHashtags(parts.join('')+' ');setShowHashtagSuggestions(false)}
  async function publish(event){
    event.preventDefault()
    if(!caption.trim()&&!file){setError('Add a caption or choose a photo/video.');return}
    if(file&&!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type)){setError('Choose a JPG, PNG, WebP, MP4 or WebM file.');return}
    if(file&&file.size>100*1024*1024){setError('Media must be 100 MB or smaller.');return}
    setBusy(true);setError('')
    let path=null
    if(file){const ext=(file.name.split('.').pop()||'bin').toLowerCase();path=user.id+'/'+crypto.randomUUID()+'.'+ext;const {error:uploadError}=await supabase.storage.from('post-media').upload(path,file,{contentType:file.type});if(uploadError){setError('Media upload failed: '+uploadError.message);setBusy(false);return}}
    const hashtagList=[...new Set(hashtags.split(/[\s,]+/).map(tag=>tag.replace(/^#/,'').trim().toLowerCase()).filter(Boolean).map(tag=>tag.replace(/[^\p{L}\p{N}_]/gu,'' )).filter(Boolean))].slice(0,30)
    const {data:post,error:postError}=await supabase.from('posts').insert({author_id:user.id,caption:caption.trim(),visibility,hashtags:hashtagList,location:location.trim()||null}).select('id').single()
    if(postError){if(path)await supabase.storage.from('post-media').remove([path]);setError('Creating the post record failed: '+postError.message);setBusy(false);return}
    if(file){const {error:mediaError}=await supabase.from('post_media').insert({post_id:post.id,storage_path:path,media_type:file.type.startsWith('video/')?'video':'image',position:0});if(mediaError){await supabase.from('posts').delete().eq('id',post.id);await supabase.storage.from('post-media').remove([path]);setError('Attaching the media failed: '+mediaError.message);setBusy(false);return}}
    navigate('/post/'+post.id,{replace:true})
  }
  return <section className="platform-page create-post-page">
    <div className="create-post-heading"><span className="eyebrow">NEW POST</span><h1>Create a post</h1><p>Share a moment with your Veyra community.</p></div>
    <form className="instagram-create-form" onSubmit={publish}>
      <div className="instagram-create-top"><strong>New post</strong><button disabled={busy}>{busy?'Sharing…':'Share'}</button></div>
      <div className="instagram-create-layout">
        <label className="instagram-upload-stage">
          {preview?(file?.type.startsWith('video/')?<video src={preview} controls/>:<img src={preview} alt="Your post preview"/>):<span className="instagram-upload-empty"><ImageIcon size={48}/><strong>Drag photos and videos here</strong><small>Share your favorite moments</small><i>Choose from computer</i></span>}
          <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)}/>
          {preview&&<span className="instagram-change-media">Change media<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)}/></span>}
        </label>
        <div className="instagram-create-details">
          <div className="instagram-create-author"><span>{profile?.avatar_url?<img src={profile.avatar_url} alt=""/>:<Users size={19}/>}</span><strong>{profile?.username?'@'+profile.username:'Your profile'}</strong></div>
          <textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={2200} placeholder="Write a caption…"/>
          <small className="instagram-caption-count">{caption.length}/2,200</small>
          <label className="instagram-extra-field hashtag-autocomplete"><span><Hash size={14}/> Hashtags</span><input value={hashtags} onFocus={()=>setShowHashtagSuggestions(true)} onBlur={()=>setTimeout(()=>setShowHashtagSuggestions(false),140)} onChange={e=>{setHashtags(e.target.value);setShowHashtagSuggestions(true)}} placeholder="#travel #memories #weekend" maxLength={500}/>{showHashtagSuggestions&&hashtagPrefix&&hashtagSuggestions.length>0&&<div className="hashtag-suggestion-list">{hashtagSuggestions.map(item=><button type="button" key={item.tag} onMouseDown={e=>e.preventDefault()} onClick={()=>chooseHashtag(item.tag)}><strong>#{item.tag}</strong><small>{item.count.toLocaleString()} {item.count===1?'post':'posts'}</small></button>)}</div>}<small>Type # and a few letters to see matching hashtags and how many posts use them.</small></label>
          <label className="instagram-extra-field"><span><MapPin size={14}/> Add location</span><input value={location} onChange={e=>setLocation(e.target.value)} placeholder="Add a place… " maxLength={120}/></label>
          <label className="instagram-audience-label">Who can see your post?</label>
          <select value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="public">Everyone · Public</option><option value="followers">Followers</option></select>
          {error&&<p className="platform-error">{error}</p>}
          <p className="instagram-create-tip">Your post will appear on your profile after you share it.</p>
          <button className="instagram-mobile-share" disabled={busy}>{busy?'Sharing…':'Share post'}</button>
        </div>
      </div>
    </form>
  </section>
}

export function PostDetailPage() {
  const navigate=useNavigate()
  const {id}=useParams()
  const [searchParams]=useSearchParams()
  const {user}=useAuth()
  const [post,setPost]=useState(null),[author,setAuthor]=useState(null),[urls,setUrls]=useState([]),[comments,setComments]=useState([]),[liked,setLiked]=useState(false),[likeCount,setLikeCount]=useState(0),[commentText,setCommentText]=useState(''),[replyTo,setReplyTo]=useState(null),[likers,setLikers]=useState([]),[showLikers,setShowLikers]=useState(false),[commentLikeRows,setCommentLikeRows]=useState([]),[commentLikerModal,setCommentLikerModal]=useState(null),[highlightComment,setHighlightComment]=useState(searchParams.get('comment')||''),[postMenuOpen,setPostMenuOpen]=useState(false),[editingCaption,setEditingCaption]=useState(false),[captionDraft,setCaptionDraft]=useState(''),[postActionBusy,setPostActionBusy]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('')
  async function loadComments(){
    const {data,error:e}=await supabase.from('comments').select('id,body,author_id,parent_id,created_at,profiles!comments_author_id_fkey(username,display_name,avatar_url)').eq('post_id',id).order('created_at',{ascending:true}).limit(200)
    if(e){setError(e.message);return}
    setComments(data||[])
    const commentIds=(data||[]).map(c=>c.id)
    if(commentIds.length){const {data:likes,error:likeError}=await supabase.from('comment_likes').select('comment_id,user_id,profiles!comment_likes_user_id_fkey(id,username,display_name,avatar_url)').in('comment_id',commentIds);if(likeError){setError(likeError.message);return}setCommentLikeRows(likes||[])}else setCommentLikeRows([])
  }
  useEffect(()=>{let alive=true;async function load(){
    setLoading(true);setError('')
    const {data,error:e}=await supabase.from('posts').select('id,author_id,caption,created_at,visibility,hashtags,location,post_media(id,storage_path,media_type,position)').eq('id',id).single()
    if(e){if(alive){setError(e.message);setLoading(false)}return}
    const [{data:person,error:pe},{count, error:le},{data:myLike,error:me}]=await Promise.all([
      supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id',data.author_id).single(),
      supabase.from('likes').select('*',{count:'exact',head:true}).eq('post_id',id),
      supabase.from('likes').select('post_id').eq('post_id',id).eq('user_id',user.id).maybeSingle()
    ])
    if(!alive)return
    if(pe){setError(pe.message);setLoading(false);return}
    if(le)setError(le.message);if(me)setError(me.message)
    setPost(data);setAuthor(person);setLikeCount(count||0);setLiked(!!myLike)
    const signed=await Promise.all((data.post_media||[]).sort((a,b)=>a.position-b.position).map(async item=>{const {data:link,error:se}=await supabase.storage.from('post-media').createSignedUrl(item.storage_path,3600);return se?null:{...item,url:link.signedUrl}}))
    if(alive){setUrls(signed.filter(Boolean));await loadComments();if(alive)setLoading(false)}
  }load();return()=>{alive=false}},[id,user?.id])
  async function loadLikers(){const {data:rows,error:e}=await supabase.from('likes').select('user_id,created_at').eq('post_id',id).order('created_at',{ascending:false}).limit(300);if(e){setError(e.message);return}const ids=(rows||[]).map(x=>x.user_id);if(!ids.length){setLikers([]);setShowLikers(true);return}const {data:people,error:pe}=await supabase.from('profiles').select('id,username,display_name,avatar_url').in('id',ids);if(pe){setError(pe.message);return}const map=new Map((people||[]).map(p=>[p.id,p]));setLikers((rows||[]).map(x=>map.get(x.user_id)).filter(Boolean));setShowLikers(true)}
  useEffect(()=>{if(!highlightComment||loading)return;const node=document.getElementById('post-comment-'+highlightComment);if(node){node.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>setHighlightComment(''),3500)}},[highlightComment,loading,comments.length])
  async function savePostEdit(){if(!post||post.author_id!==user.id)return;setPostActionBusy(true);setError('');const {error:e}=await supabase.from('posts').update({caption:captionDraft.trim()}).eq('id',id).eq('author_id',user.id);if(e)setError(e.message);else{setPost({...post,caption:captionDraft.trim()});setEditingCaption(false);setPostMenuOpen(false)}setPostActionBusy(false)}
  async function deletePost(){if(!post||post.author_id!==user.id||postActionBusy)return;if(!window.confirm('Delete this post permanently?'))return;setPostActionBusy(true);setError('');try{const {data:media}=await supabase.from('post_media').select('storage_path').eq('post_id',id);const {data:deleted,error:e}=await supabase.rpc('delete_veyra_post',{p_post_id:id});if(e)throw e;if(!deleted)throw new Error('The post was not deleted. Check that you are signed in as its author.');if(media?.length){const paths=media.map(item=>item.storage_path).filter(Boolean);if(paths.length){const {error:storageError}=await supabase.storage.from('post-media').remove(paths);if(storageError)console.warn('Post deleted, but some media files could not be removed:',storageError.message)}}navigate('/',{replace:true})}catch(e){setError(e?.message||'Could not delete this post.');setPostActionBusy(false)}}
  async function toggleLike(){
    if(!user)return
    const next=!liked;setLiked(next);setLikeCount(n=>Math.max(0,n+(next?1:-1)))
    const result=next?await supabase.from('likes').insert({post_id:id,user_id:user.id}):await supabase.from('likes').delete().eq('post_id',id).eq('user_id',user.id)
    if(result.error){setLiked(!next);setLikeCount(n=>Math.max(0,n+(next?-1:1)));setError(result.error.message)}
  }
  async function toggleCommentLike(comment){const existing=commentLikeRows.some(x=>x.comment_id===comment.id&&x.user_id===user.id);const before=commentLikeRows;setCommentLikeRows(rows=>existing?rows.filter(x=>!(x.comment_id===comment.id&&x.user_id===user.id)):[...rows,{comment_id:comment.id,user_id:user.id,profiles:{id:user.id,username:user.user_metadata?.username||'you',display_name:'You',avatar_url:null}}]);const result=existing?await supabase.from('comment_likes').delete().eq('comment_id',comment.id).eq('user_id',user.id):await supabase.from('comment_likes').insert({comment_id:comment.id,user_id:user.id});if(result.error){setCommentLikeRows(before);setError(result.error.message)}else{const {data}=await supabase.from('comment_likes').select('comment_id,user_id,profiles!comment_likes_user_id_fkey(id,username,display_name,avatar_url)').eq('comment_id',comment.id);if(data)setCommentLikeRows(rows=>[...rows.filter(x=>x.comment_id!==comment.id),...data])}}
  function commentLikeControl(comment){const likes=commentLikeRows.filter(x=>x.comment_id===comment.id);const mine=likes.some(x=>x.user_id===user.id);const authorLiked=likes.some(x=>x.user_id===post.author_id);return <div className="comment-like-control"><button type="button" className={'comment-heart '+(authorLiked?'author-liked':mine?'is-liked':'')} onClick={()=>toggleCommentLike(comment)} aria-label={mine?'Unlike comment':'Like comment'}><Heart size={15} fill={authorLiked||mine?'currentColor':'none'}/></button>{likes.length>0&&<button type="button" className="comment-like-count" onClick={()=>setCommentLikerModal({id:comment.id,likes})}>{likes.length}</button>}{authorLiked&&<span className="author-liked-label">Author liked this</span>}</div>}
  async function sendComment(event){
    event.preventDefault();if(!commentText.trim())return
    setBusy(true);setError('')
    const {error:e}=await supabase.from('comments').insert({post_id:id,author_id:user.id,body:commentText.trim(),parent_id:replyTo?.id||null})
    if(e)setError(e.message);else{setCommentText('');setReplyTo(null);await loadComments()}
    setBusy(false)
  }
  if(loading)return <div className="platform-empty">Loading post…</div>
  if(error&&!post)return <section className="platform-page"><p className="platform-error">{error}</p><Link to="/profile">Back to profile</Link></section>
  if(!post)return null
  const topComments=comments.filter(c=>!c.parent_id)
  return <section className="platform-page post-detail-page"><Link to={'/profile/'+(author?.username||'')} className="post-detail-back">← Back to profile</Link><article className="post-detail-card instagram-post-detail">
    <div className="instagram-post-media">{urls.length?urls.map(item=>item.media_type==='video'?<video key={item.id} src={item.url} controls playsInline/>:<img key={item.id} src={item.url} alt="Post media"/>):<div className="instagram-post-no-media">Veyra post</div>}</div>
    <div className="instagram-post-side">
      <header className="post-detail-header">{author?.avatar_url?<img src={author.avatar_url} alt=""/>:<span><Users size={18}/></span>}<div><strong>{author?.display_name||author?.username}</strong><small>@{author?.username} · {new Date(post.created_at).toLocaleDateString()}</small></div>{post.author_id===user.id&&<div className="post-owner-actions"><button type="button" className="post-owner-menu-trigger" aria-label="Post options" onClick={()=>setPostMenuOpen(value=>!value)}><MoreHorizontal size={21}/></button>{postMenuOpen&&<div className="post-owner-menu"><button type="button" onClick={()=>{setCaptionDraft(post.caption||'');setEditingCaption(true);setPostMenuOpen(false)}}><Pencil size={14}/> Edit post</button><button type="button" className="danger" disabled={postActionBusy} onClick={deletePost}><Trash2 size={14}/> Delete post</button></div>}</div>}</header>
      <div className="instagram-post-scroll">
        <div className="instagram-post-caption-row"><span className="instagram-post-avatar">{author?.avatar_url?<img src={author.avatar_url} alt=""/>:<Users size={15}/>}</span><div><strong>@{author?.username}</strong>{editingCaption?<div className="post-edit-caption"><textarea value={captionDraft} onChange={event=>setCaptionDraft(event.target.value)} maxLength={2200} autoFocus/><div><button type="button" onClick={()=>setEditingCaption(false)}>Cancel</button><button type="button" disabled={postActionBusy} onClick={savePostEdit}>{postActionBusy?'Saving…':'Save changes'}</button></div></div>:<p>{post.caption}</p>}
          {(post.hashtags||[]).length>0&&<div className="instagram-post-hashtags">{post.hashtags.map(tag=><Link key={tag} to={"/explore?tag="+encodeURIComponent(tag)}>#{tag}</Link>)}</div>}
          {post.location&&<div className="instagram-post-location"><MapPin size={13}/>{post.location}</div>}
          <small>{new Date(post.created_at).toLocaleDateString()}</small></div></div>
        <section className="post-detail-comments"><h3>Comments · {comments.length}</h3>
          {topComments.length===0?<p className="post-no-comments">No comments yet. Start the conversation.</p>:topComments.map(comment=><div id={'post-comment-'+comment.id} className={'post-comment-thread '+(highlightComment===comment.id?'post-comment-highlight':'')} key={comment.id}><div className="post-comment"><span className="post-comment-avatar">{comment.profiles?.avatar_url?<img src={comment.profiles.avatar_url} alt=""/>:<Users size={15}/>}</span><div><p><strong>{comment.profiles?.display_name||comment.profiles?.username||'Veyra member'}</strong> {comment.body}</p><small>{new Date(comment.created_at).toLocaleString()}</small><button type="button" onClick={()=>setReplyTo(comment)}>Reply</button>{commentLikeControl(comment)}</div></div>{comments.filter(reply=>reply.parent_id===comment.id).map(reply=><div id={'post-comment-'+reply.id} className={'post-comment post-comment-reply '+(highlightComment===reply.id?'post-comment-highlight':'')} key={reply.id}><span className="post-comment-avatar">{reply.profiles?.avatar_url?<img src={reply.profiles.avatar_url} alt=""/>:<Users size={15}/>}</span><div><p><strong>{reply.profiles?.display_name||reply.profiles?.username||'Veyra member'}</strong> {reply.body}</p><small>{new Date(reply.created_at).toLocaleString()}</small>{commentLikeControl(reply)}</div></div>)}</div>)}
        </section>
      </div>
      <div className="instagram-post-bottom"><div className="post-detail-actions"><button type="button" className={liked?'is-liked':''} onClick={toggleLike}><Heart size={20} fill={liked?'currentColor':'none'}/></button><button type="button" onClick={()=>document.getElementById('post-comment-input')?.focus()}><MessageCircle size={19}/></button><button type="button" className="post-like-count" onClick={loadLikers}>{likeCount} {likeCount===1?'like':'likes'}</button></div>
        <form className="post-comment-form" onSubmit={sendComment}>{replyTo&&<div className="post-replying-to">Replying to {replyTo.profiles?.username||'comment'} <button type="button" onClick={()=>setReplyTo(null)}>Cancel</button></div>}<input id="post-comment-input" value={commentText} onChange={e=>setCommentText(e.target.value)} placeholder={replyTo?'Write a reply…':'Add a comment…'} maxLength={2200}/><button disabled={busy||!commentText.trim()}>{busy?'Posting…':'Post'}</button></form>
      </div>
      {error&&<p className="platform-error post-detail-error">{error}</p>}
      {commentLikerModal&&<div className="post-likers-backdrop" onClick={()=>setCommentLikerModal(null)}><section className="post-likers-modal" onClick={e=>e.stopPropagation()}><header><strong>Comment likes</strong><button type="button" onClick={()=>setCommentLikerModal(null)} aria-label="Close"><X size={18}/></button></header>{commentLikerModal.likes.map((like,i)=><Link key={like.user_id} to={'/profile/'+(like.profiles?.username||'')} onClick={()=>setCommentLikerModal(null)} className="post-liker-row">{like.profiles?.avatar_url?<img src={like.profiles.avatar_url} alt=""/>:<span className="post-comment-avatar"><Users size={15}/></span>}<span><strong>{like.profiles?.display_name||like.profiles?.username||'Veyra member'}</strong><small>@{like.profiles?.username}</small></span></Link>)}</section></div>}
      {showLikers&&<div className="post-likers-backdrop" onClick={()=>setShowLikers(false)}><section className="post-likers-modal" onClick={e=>e.stopPropagation()}><header><strong>Liked by</strong><button type="button" onClick={()=>setShowLikers(false)} aria-label="Close"><X size={18}/></button></header>{likers.length===0?<p className="post-no-comments">No likes yet.</p>:likers.map(person=><Link key={person.id} to={'/profile/'+person.username} onClick={()=>setShowLikers(false)} className="post-liker-row">{person.avatar_url?<img src={person.avatar_url} alt=""/>:<span className="post-comment-avatar"><Users size={15}/></span>}<span><strong>{person.display_name||person.username}</strong><small>@{person.username}</small></span></Link>)}</section></div>}
    </div>
  </article></section>
}

export function ReelsPage() {
  const [items,setItems]=useState([]),[urls,setUrls]=useState({}),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const viewed=useRef(new Set())
  useEffect(()=>{let alive=true;async function load(){const {data,error:e}=await supabase.rpc('get_veyra_reels',{p_limit:40});if(!alive)return;if(e){setError(e.message);setLoading(false);return}setItems(data||[]);const pairs=await Promise.all((data||[]).map(async item=>{const {data:media,error:me}=await supabase.storage.from('post-media').createSignedUrl(item.storage_path,3600);return [item.post_id,me?null:media.signedUrl]}));if(alive)setUrls(Object.fromEntries(pairs.filter(x=>x[1])));setLoading(false)}load();return()=>{alive=false}},[])
  function recordPlay(postId){if(viewed.current.has(postId))return;viewed.current.add(postId);supabase.rpc('record_veyra_post_view',{p_post_id:postId}).then(({error:e})=>{if(e)setError(e.message)})}
  return <Shell eyebrow="SHORT-FORM VIDEO" title="Reels" description="Discover public videos. Scroll vertically and play the videos you want to watch.">
    {error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Finding Reels…</p>:items.length===0?<div className="creator-empty"><Film size={28}/><strong>No Reels yet</strong><span>When public video posts are shared, they will appear here.</span></div>:<div className="veyra-reels-grid">{items.map(item=><article key={item.post_id} className="veyra-reel-card">{urls[item.post_id]?<video src={urls[item.post_id]} controls playsInline preload="metadata" onPlay={()=>recordPlay(item.post_id)}/>:<div className="reel-unavailable"><Play size={24}/><span>Video preview unavailable</span></div>}<div className="veyra-reel-caption"><strong>@{item.username}</strong><p>{item.caption}</p><button type="button" className="reel-share-button" onClick={async()=>{const url=window.location.origin+'/reels?post='+item.post_id;try{if(navigator.share)await navigator.share({title:'Veyra Reel',url});else{await navigator.clipboard.writeText(url);setError('Reel link copied.')}}catch(e){if(e.name!=='AbortError')setError('Could not share this Reel.')}}}><Upload size={15}/> Share Reel</button></div></article>)}</div>}
  </Shell>
}

export function CloseFriendsPage() {
  const {user}=useAuth()
  const [friends,setFriends]=useState([]),[people,setPeople]=useState([]),[query,setQuery]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState('')
  async function load(){setLoading(true);const {data,error:e}=await supabase.from('close_friends').select('friend_id,profiles!close_friends_friend_id_fkey(id,username,display_name,avatar_url)').eq('owner_id',user.id).order('created_at',{ascending:false});if(e)setError(e.message);else setFriends((data||[]).map(x=>x.profiles).filter(Boolean));setLoading(false)}
  useEffect(()=>{load()},[user?.id])
  async function search(value){setQuery(value);if(value.trim().length<2){setPeople([]);return}const {data,error:e}=await supabase.rpc('search_veyra_people',{p_query:value.trim()});if(e)setError(e.message);else setPeople((data||[]).filter(p=>p.id!==user.id))}
  async function toggle(person,remove){setBusy(person.id);setError('');const result=remove?await supabase.from('close_friends').delete().eq('owner_id',user.id).eq('friend_id',person.id):await supabase.from('close_friends').insert({owner_id:user.id,friend_id:person.id});if(result.error)setError(result.error.message);else await load();setBusy('')}
  return <Shell eyebrow="YOUR INNER CIRCLE" title="Close Friends" description="Choose who can see stories you share with your Close Friends audience.">
    <div className="creator-search"><Users size={17}/><input value={query} onChange={e=>search(e.target.value)} placeholder="Find people to add"/></div>
    {error&&<p className="platform-error">{error}</p>}
    {people.length>0&&<div className="creator-people-results">{people.map(p=><article key={p.id}><span>{p.avatar_url?<img src={p.avatar_url} alt=""/>:<Users size={18}/>}</span><div><strong>{p.display_name||p.username}</strong><small>@{p.username}</small></div><button disabled={busy===p.id||friends.some(f=>f.id===p.id)} onClick={()=>toggle(p,false)}>{friends.some(f=>f.id===p.id)?'Added':'Add'}</button></article>)}</div>}
    <h2 className="creator-subheading">Your list · {friends.length}</h2>
    {loading?<p className="platform-empty">Loading Close Friends…</p>:friends.length===0?<p className="platform-empty">Your list is empty. Search above to add people.</p>:<div className="creator-people-results">{friends.map(p=><article key={p.id}><span>{p.avatar_url?<img src={p.avatar_url} alt=""/>:<Users size={18}/>}</span><div><strong>{p.display_name||p.username}</strong><small>@{p.username}</small></div><button className="secondary" disabled={busy===p.id} onClick={()=>toggle(p,true)}>Remove</button></article>)}</div>}
  </Shell>
}

export function VerificationPage() {
  const {user}=useAuth()
  const [form,setForm]=useState({full_name:'',category:'creator',profile_url:'',explanation:''}),[requests,setRequests]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  useEffect(()=>{supabase.from('verification_requests').select('id,category,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).then(({data,error:e})=>{if(e)setError(e.message);else setRequests(data||[])})},[user?.id])
  async function submit(event){event.preventDefault();setBusy(true);setError('');setNotice('');const {data,error:submitError}=await supabase.from('verification_requests').insert({...form,user_id:user.id}).select('id,category,status,created_at').single();if(submitError)setError(submitError.message);else{setRequests(v=>[data,...v]);setNotice('Your verification request has been submitted.');setForm({full_name:'',category:'creator',profile_url:'',explanation:''})}setBusy(false)}
  return <Shell eyebrow="ACCOUNT AUTHENTICITY" title="Request verification" description="Submit a request for the Veyra team to review. A request does not guarantee approval.">
    <form className="creator-form" onSubmit={submit}><label>Full name<input required minLength={2} maxLength={100} value={form.full_name} onChange={e=>setForm(v=>({...v,full_name:e.target.value}))}/></label><label>Category<select value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}><option value="creator">Creator</option><option value="business">Business</option><option value="public_figure">Public figure</option><option value="other">Other</option></select></label><label>Official website or profile link (optional)<input type="url" value={form.profile_url} onChange={e=>setForm(v=>({...v,profile_url:e.target.value}))}/></label><label>Why should this account be verified?<textarea required minLength={20} maxLength={1200} value={form.explanation} onChange={e=>setForm(v=>({...v,explanation:e.target.value}))}/></label><button disabled={busy}>{busy?'Submitting…':'Submit request'}</button></form>
    {error&&<p className="platform-error">{error}</p>}{notice&&<p className="creator-success"><CheckCircle2 size={16}/>{notice}</p>}
    <h2 className="creator-subheading">Your requests</h2>{requests.map(r=><article className="creator-request-row" key={r.id}><span>{r.category.replaceAll('_',' ')}</span><b className={'status-'+r.status}>{r.status}</b><small>{new Date(r.created_at).toLocaleDateString()}</small></article>)}
  </Shell>
}

export function PrivacyCenterPage() {
  const {user}=useAuth()
  const [blocked,setBlocked]=useState([]),[people,setPeople]=useState([]),[query,setQuery]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState('')
  async function load(){const {data,error:e}=await supabase.from('blocked_users').select('blocked_id,profiles!blocked_users_blocked_id_fkey(id,username,display_name,avatar_url)').eq('blocker_id',user.id);if(e)setError(e.message);else setBlocked((data||[]).map(x=>x.profiles).filter(Boolean))}
  useEffect(()=>{load()},[user?.id])
  async function search(value){setQuery(value);if(value.trim().length<2){setPeople([]);return}const {data,error:e}=await supabase.rpc('search_veyra_people',{p_query:value.trim()});if(e)setError(e.message);else setPeople((data||[]).filter(p=>p.id!==user.id))}
  async function change(person,remove){setBusy(person.id);const r=remove?await supabase.from('blocked_users').delete().eq('blocker_id',user.id).eq('blocked_id',person.id):await supabase.from('blocked_users').insert({blocker_id:user.id,blocked_id:person.id});if(r.error)setError(r.error.message);else await load();setBusy('')}
  return <Shell eyebrow="YOUR ACCOUNT CONTROLS" title="Privacy & security" description="Manage blocked accounts and your audience controls.">
    <div className="creator-info-card"><Shield size={20}/><div><strong>Profile privacy</strong><p>Choose public or private profile visibility in Settings → Privacy & Presence.</p><Link to="/settings">Open privacy settings</Link></div></div>
    <div className="creator-info-card"><Users size={20}/><div><strong>Close Friends</strong><p>Manage the people who can see your Close Friends stories.</p><Link to="/close-friends">Manage Close Friends</Link></div></div>
    <h2 className="creator-subheading">Blocked accounts</h2><div className="creator-search"><Lock size={17}/><input value={query} onChange={e=>search(e.target.value)} placeholder="Search account to block"/></div>{error&&<p className="platform-error">{error}</p>}
    {people.map(p=><article className="creator-block-row" key={p.id}><span><strong>{p.display_name||p.username}</strong><small>@{p.username}</small></span><button disabled={busy===p.id||blocked.some(b=>b.id===p.id)} onClick={()=>change(p,false)}>Block</button></article>)}
    {blocked.map(p=><article className="creator-block-row" key={p.id}><span><strong>{p.display_name||p.username}</strong><small>@{p.username}</small></span><button className="secondary" disabled={busy===p.id} onClick={()=>change(p,true)}>Unblock</button></article>)}
    {blocked.length===0&&people.length===0&&<p className="platform-empty">No blocked accounts.</p>}
    <div className="creator-info-card"><Lock size={20}/><div><strong>Account security</strong><p>Keep your password private and use the password update option in account settings.</p><Link to="/settings">Open account settings</Link></div></div>
  </Shell>
}

export function StoriesBar() {
  const {user}=useAuth()
  const input=useRef(null)
  const [stories,setStories]=useState([]),[selected,setSelected]=useState(null),[mediaUrl,setMediaUrl]=useState(''),[audience,setAudience]=useState('followers'),[replyText,setReplyText]=useState(''),[storyViewers,setStoryViewers]=useState([]),[storyReactions,setStoryReactions]=useState([]),[showViewerList,setShowViewerList]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reactionNotice,setReactionNotice]=useState('')
  async function load(){const {data,error:e}=await supabase.rpc('get_veyra_story_feed');if(e)setError(e.message);else setStories(data||[])}
  useEffect(()=>{load()},[user?.id])
  async function createStory(file){if(!file)return;if(!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type)){setError('Choose a JPG, PNG, WebP or supported MP4/WebM video.');return}if(file.size>50*1024*1024){setError('Story files must be 50 MB or smaller.');return}setBusy(true);setError('');const ext=file.name.split('.').pop().toLowerCase();const path=user.id+'/'+crypto.randomUUID()+'.'+ext;const {error:up}=await supabase.storage.from('veyra-stories').upload(path,file,{contentType:file.type});if(up){setError(up.message);setBusy(false);return}const {error:e}=await supabase.from('stories').insert({author_id:user.id,media_path:path,media_type:file.type.startsWith('video/')?'video':'image',audience}).select().single();if(e)setError(e.message);else await load();setBusy(false);if(input.current)input.current.value=''}
  async function openStory(story){setSelected(story);setMediaUrl('');setStoryViewers([]);setStoryReactions([]);setShowViewerList(false);setReactionNotice('');const {data,error:e}=await supabase.storage.from('veyra-stories').createSignedUrl(story.media_path,900);if(e){setError(e.message);return}setMediaUrl(data.signedUrl);if(story.author_id!==user.id){const {error:viewError}=await supabase.from('story_views').upsert({story_id:story.story_id,viewer_id:user.id},{onConflict:'story_id,viewer_id',ignoreDuplicates:true});if(viewError)setError(viewError.message)}else{const [{data:views,error:ve},{data:rx,error:re}]=await Promise.all([supabase.from('story_views').select('viewer_id,profiles!story_views_viewer_id_fkey(username,display_name,avatar_url)').eq('story_id',story.story_id).neq('viewer_id',user.id).order('viewed_at',{ascending:false}),supabase.from('story_reactions').select('user_id,emoji,profiles!story_reactions_user_id_fkey(username,display_name,avatar_url)').eq('story_id',story.story_id).neq('user_id',user.id).order('created_at',{ascending:false})]);if(ve)setError(ve.message);else setStoryViewers(views||[]);if(re)setError(re.message);else setStoryReactions(rx||[])}}
  async function react(emoji){if(!selected)return;setError('');const {error:e}=await supabase.rpc('react_veyra_story',{p_story_id:selected.story_id,p_emoji:emoji});if(e){setError(e.message);return}setReactionNotice('Reaction sent. The story owner will be notified automatically.')}
  async function sendStoryReply(event){event.preventDefault();if(!selected||!replyText.trim())return;const {error:e}=await supabase.from('story_replies').insert({story_id:selected.story_id,sender_id:user.id,body:replyText.trim()});if(e)setError(e.message);else setReplyText('')}
  return (
    <>
      <section className="veyra-stories-bar">
        <div className="veyra-story-own">
          <button type="button" onClick={() => input.current?.click()} disabled={busy}>
            <span className="story-add-mark">{busy ? '…' : '+'}</span>
            <strong>Your story</strong>
          </button>
          <div className="story-audience-picker" role="group" aria-label="Choose story audience">
            <button type="button" className={audience === 'followers' ? 'active' : ''} onClick={() => setAudience('followers')}>Followers</button>
            <button type="button" className={audience === 'close_friends' ? 'active' : ''} onClick={() => setAudience('close_friends')}>Close Friends</button>
          </div>
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={(e) => createStory(e.target.files?.[0])} />
        </div>
        {stories.map((story) => (
          <button type="button" className="veyra-story-person" key={story.story_id} onClick={() => openStory(story)}>
            <span>{story.avatar_url ? <img src={story.avatar_url} alt="" /> : <Users size={18} />}</span>
            <strong>{story.author_id === user.id ? 'Your story' : story.username}</strong>
          </button>
        ))}
      </section>
      {error && <p className="platform-error">{error}</p>}
      {selected && (
        <div className="story-viewer-backdrop" onClick={() => { setSelected(null); setMediaUrl(''); }}>
          <button type="button" className="story-viewer-close" onClick={() => { setSelected(null); setMediaUrl(''); }} aria-label="Close story"><X /></button>
          <div className="story-viewer-card" onClick={(e) => e.stopPropagation()}>
            {mediaUrl && (selected.media_type === 'video' ? <video src={mediaUrl} autoPlay controls playsInline /> : <img src={mediaUrl} alt="Story" />)}
            <div className="story-viewer-actions">
              <strong>@{selected.username}</strong>
              <span>{selected.audience === 'close_friends' ? 'Close Friends' : 'Story'}</span>
              <button type="button" onClick={() => react('❤️')}>❤️</button>
              <button type="button" onClick={() => react('🔥')}>🔥</button>
              <button type="button" onClick={() => react('👏')}>👏</button>
            </div>
            {reactionNotice && <p className="story-reaction-notice">{reactionNotice}</p>}
            {selected.author_id === user.id && (
              <div className="story-viewer-list">
                <button type="button" className="story-viewer-eye" onClick={() => setShowViewerList((value) => !value)}>
                  <Eye size={18} /><strong>{storyViewers.length} views</strong>
                </button>
                {showViewerList && (
                  <div className="story-viewer-people">
                    {storyReactions.map((reaction) => (
                      <Link className="story-viewer-person reacted" key={reaction.user_id} to={'/profile/' + reaction.profiles?.username} onClick={() => setSelected(null)}>
                        <span className="story-viewer-avatar">
                          {reaction.profiles?.avatar_url ? <img src={reaction.profiles.avatar_url} alt="" /> : null}
                          <i>{reaction.emoji}</i>
                        </span>
                        <strong>{reaction.profiles?.display_name || reaction.profiles?.username || 'Veyra member'}</strong>
                      </Link>
                    ))}
                    {storyViewers.filter((view) => !storyReactions.some((reaction) => reaction.user_id === view.viewer_id)).map((view) => (
                      <Link className="story-viewer-person" key={view.viewer_id} to={'/profile/' + view.profiles?.username} onClick={() => setSelected(null)}>
                        <span className="story-viewer-avatar">{view.profiles?.avatar_url ? <img src={view.profiles.avatar_url} alt="" /> : null}</span>
                        <strong>{view.profiles?.display_name || view.profiles?.username || 'Veyra member'}</strong>
                      </Link>
                    ))}
                    {storyViewers.length === 0 && storyReactions.length === 0 && <small>No viewers yet.</small>}
                  </div>
                )}
              </div>
            )}
            <form className="story-reply-form" onSubmit={sendStoryReply}>
              <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Reply to story…" maxLength={1000} />
              <button disabled={!replyText.trim()}>Send</button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}


export function VerificationReviewPage() {
  const [requests,setRequests]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState('')
  async function load(){setLoading(true);const {data,error:e}=await supabase.from('verification_requests').select('id,user_id,full_name,category,profile_url,explanation,status,created_at,profiles!verification_requests_user_id_fkey(username,display_name,avatar_url)').order('created_at',{ascending:false}).limit(100);if(e)setError(e.message);else{setRequests(data||[]);setError('')}setLoading(false)}
  useEffect(()=>{load()},[])
  async function review(item,approve){setBusy(item.id);const {error:e}=await supabase.rpc('review_veyra_verification',{p_request_id:item.id,p_approve:approve});if(e)setError(e.message);else await load();setBusy('')}
  return <Shell eyebrow="STAFF REVIEW" title="Verification requests" description="Review authenticity requests submitted by Veyra members.">
    {error&&<p className="platform-error">{error}</p>}{loading?<p className="platform-empty">Loading requests…</p>:requests.length===0?<p className="platform-empty">No verification requests have been submitted.</p>:<div className="creator-review-list">{requests.map(item=><article key={item.id}><header><div>{item.profiles?.avatar_url?<img src={item.profiles.avatar_url} alt=""/>:<BadgeCheck size={20}/>}<span><strong>{item.profiles?.display_name||item.profiles?.username||item.full_name}</strong><small>@{item.profiles?.username||'member'} · {item.category.replaceAll('_',' ')}</small></span></div><b className={'status-'+item.status}>{item.status}</b></header><p><strong>Applicant name:</strong> {item.full_name}</p><p>{item.explanation}</p>{item.profile_url&&<a href={item.profile_url} target="_blank" rel="noreferrer">Review supporting profile</a>}{item.status==='pending'&&<footer><button disabled={busy===item.id} onClick={()=>review(item,true)}>Approve & verify</button><button className="secondary" disabled={busy===item.id} onClick={()=>review(item,false)}>Reject</button></footer>}</article>)}</div>}
  </Shell>
}
