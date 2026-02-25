import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, XCircle, Trash2, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { postsApi } from '../lib/api';

interface Post {
  id: string;
  platformPostId: string;
  platform: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  content: string;
  mediaUrl: string;
  mediaType: string;
  originalUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export default function ModerationPage() {
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const queryClient = useQueryClient();

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ['posts', statusFilter],
    queryFn: async () => {
      const response = await postsApi.getAll({ status: statusFilter, limit: 50 });
      return response.data.data;
    },
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' | 'hide' }) =>
      postsApi.moderate(id, action),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      toast.success('Post moderated successfully');
    },
    onError: () => toast.error('Failed to moderate post'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => postsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      toast.success('Post deleted');
    },
    onError: () => toast.error('Failed to delete post'),
  });

  const handleApprove = (id: string) => moderateMutation.mutate({ id, action: 'approve' });
  const handleReject = (id: string) => moderateMutation.mutate({ id, action: 'reject' });
  const handleDelete = (id: string) => {
    if (confirm('Delete this post permanently?')) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Moderation Queue</h1>
          <p className="text-gray-500 mt-1">Review and moderate posts from social media</p>
        </div>
        
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
        >
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="">All</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
        </div>
      ) : posts.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <p className="text-gray-500">No posts to moderate</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {posts.map((post: Post) => (
            <div key={post.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
              <div className="flex items-start gap-4">
                <img
                  src={post.authorAvatarUrl || '/default-avatar.png'}
                  alt={post.authorDisplayName}
                  className="w-12 h-12 rounded-full object-cover"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-900">{post.authorDisplayName}</span>
                    <span className="text-gray-500">@{post.authorUsername}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      post.platform === 'twitter' ? 'bg-blue-100 text-blue-700' :
                      post.platform === 'instagram' ? 'bg-pink-100 text-pink-700' :
                      'bg-red-100 text-red-700'
                    }`}>
                      {post.platform}
                    </span>
                    <span className={`ml-auto px-2 py-0.5 rounded-full text-xs font-medium ${
                      post.status === 'approved' ? 'bg-green-100 text-green-700' :
                      post.status === 'rejected' ? 'bg-red-100 text-red-700' :
                      'bg-yellow-100 text-yellow-700'
                    }`}>
                      {post.status}
                    </span>
                  </div>
                  <p className="mt-2 text-gray-700 whitespace-pre-wrap">{post.content}</p>
                  {post.mediaUrl && (
                    <div className="mt-3">
                      {post.mediaType === 'video' ? (
                        <video src={post.mediaUrl} controls className="max-h-64 rounded-lg" />
                      ) : (
                        <img src={post.mediaUrl} alt="" className="max-h-64 rounded-lg object-cover" />
                      )}
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    {post.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleApprove(post.id)}
                          disabled={moderateMutation.isPending}
                          className="flex items-center gap-1 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm"
                        >
                          <CheckCircle className="w-4 h-4" />
                          Approve
                        </button>
                        <button
                          onClick={() => handleReject(post.id)}
                          disabled={moderateMutation.isPending}
                          className="flex items-center gap-1 px-3 py-1.5 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors text-sm"
                        >
                          <XCircle className="w-4 h-4" />
                          Reject
                        </button>
                      </>
                    )}
                    <a
                      href={post.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm"
                    >
                      <ExternalLink className="w-4 h-4" />
                      View Original
                    </a>
                    <button
                      onClick={() => handleDelete(post.id)}
                      disabled={deleteMutation.isPending}
                      className="flex items-center gap-1 px-3 py-1.5 bg-red-100 text-red-700 rounded-lg hover:bg-red-200 transition-colors text-sm ml-auto"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
