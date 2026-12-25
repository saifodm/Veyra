import { Plus } from 'lucide-react'
import { stories, posts } from '../data/demo'
import PostCard from '../components/PostCard'
export default function Home() {
  return <div className="feed-column">
    <section className="stories-card">
      {stories.map((story) => <button className="story" key={story.name} type="button">
        <span className={`story-ring ${story.own ? 'own-story' : ''}`}><img src={story.avatar} alt="" loading="lazy"/>{story.own && <i><Plus size={13}/></i>}</span>
        <span>{story.name}</span>
      </button>)}
    </section>
    <div className="feed-title"><div><span className="eyebrow">YOUR COMMUNITY</span><h1>Good morning.</h1><p>A little inspiration from people you follow.</p></div></div>
    {posts.map(post => <PostCard key={post.id} post={post}/>)}
  </div>
}