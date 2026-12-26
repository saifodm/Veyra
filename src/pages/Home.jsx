import { StoriesBar } from './CreatorFeatures'
import { posts } from '../data/demo'
import PostCard from '../components/PostCard'

export default function Home() {
 return <div className="feed-column">
  <StoriesBar/>
  <div className="feed-title"><div><span className="eyebrow">YOUR COMMUNITY</span><h1>Good morning.</h1><p>A little inspiration from people you follow.</p></div></div>
  {posts.map(post=><PostCard key={post.id} post={post}/>)}
 </div>
}
