import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Twitter, Instagram, Youtube, RefreshCw } from 'lucide-react';
import { wallsApi, postsApi } from '../lib/api';
import { socketService } from '../lib/socket';

interface Post {
  id: string;
  platform: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  content: string;
  mediaUrl: string;
  mediaType: string;
  originalUrl: string;
  createdAt: string;
}

const PlatformIcon = ({ platform }: { platform: string }) => {
  switch (platform) {
    case 'twitter': return <Twitter className="w-4 h-4 text-blue-400" />;
    case 'instagram': return <Instagram className="w-4 h-4 text-pink-500" />;
    case 'youtube': return <Youtube className="w-4 h-4 text-red-500" />;
    default: return null;
  }
};

export default function PublicWallPage() {
  const { slug } = useParams<{ slug: string }>();
  const [livePosts, setLivePosts] = useState<Post[]>([]);

  const { data: wall } = useQuery({
    queryKey: ['public-wall', slug],
    queryFn: async () => {
      const response = await wallsApi.getBySlug(slug!);
      return response.data.data;
    },
    enabled: !!slug,
  });

  const { data: posts = [], isLoading, refetch } = useQuery({
    queryKey: ['public-posts', wall?.id],
    queryFn: async () => {
      const response = await postsApi.getByWall(wall!.id, { status: 'approved', limit: 50 });
      return response.data.data;
    },
    enabled: !!wall?.id,
    refetchInterval: 30000,
  });

  useEffect(() => {
    setLivePosts(posts);
  }, [posts]);

  useEffect(() => {
    if (!wall?.id) return;

    socketService.connect();
    socketService.joinWall(wall.id);

    socketService.onNewPost((post: Post) => {
      setLivePosts(prev => [post, ...prev].slice(0, 50));
    });

    socketService.onPostModerated(({ postId, status }) => {
      if (status === 'rejected') {
        setLivePosts(prev => prev.filter(p => p.id !== postId));
      }
    });

    return () => {
      socketService.leaveWall(wall.id);
    };
  }, [wall?.id]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white"></div>
      </div>
    );
  }

  if (!wall) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
        <div className="text-white text-xl">Wall not found</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800">
      <header className="sticky top-0 z-10 bg-gray-900/80 backdrop-blur-lg border-b border-gray-700 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">{wall.name}</h1>
            {wall.description && (
              <p className="text-gray-400 mt-1">{wall.description}</p>
            )}
          </div>
          <button
            onClick={() => refetch()}
            className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {livePosts.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-gray-400 text-lg">No posts yet. Check back soon!</p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 space-y-4">
            {livePosts.map((post) => (
              <a
                key={post.id}
                href={post.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block break-inside-avoid bg-white rounded-xl shadow-lg hover:shadow-xl transition-all hover:-translate-y-1 overflow-hidden"
              >
                {post.mediaUrl && post.mediaType === 'image' && (
                  <img
                    src={post.mediaUrl}
                    alt=""
                    className="w-full object-cover"
                    loading="lazy"
                  />
                )}
                <div className="p-4">
                  <div className="flex items-center gap-3 mb-3">
                    <img
                      src={post.authorAvatarUrl || '/default-avatar.png'}
                      alt={post.authorDisplayName}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900 truncate">
                        {post.authorDisplayName}
                      </p>
                      <p className="text-sm text-gray-500 truncate">
                        @{post.authorUsername}
                      </p>
                    </div>
                    <PlatformIcon platform={post.platform} />
                  </div>
                  {post.content && (
                    <p className="text-gray-700 text-sm line-clamp-4">{post.content}</p>
                  )}
                  <p className="text-xs text-gray-400 mt-3">
                    {new Date(post.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </a>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
