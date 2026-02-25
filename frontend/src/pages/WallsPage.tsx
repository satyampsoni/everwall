import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { wallsApi } from '../lib/api';
import toast from 'react-hot-toast';
import { 
  Plus, 
  LayoutGrid, 
  ExternalLink,
  Trash2,
  Eye,
  EyeOff,
  Settings
} from 'lucide-react';

interface Wall {
  id: string;
  name: string;
  slug: string;
  description?: string;
  isActive: boolean;
  isPublic: boolean;
  createdAt: string;
  stats?: {
    total: number;
    pending: number;
    approved: number;
  };
}

export default function WallsPage() {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newWall, setNewWall] = useState({ name: '', slug: '', description: '' });
  
  const queryClient = useQueryClient();
  
  const { data: walls, isLoading } = useQuery({
    queryKey: ['walls'],
    queryFn: async () => {
      const response = await wallsApi.getAll();
      return response.data.data as Wall[];
    },
  });
  
  const createMutation = useMutation({
    mutationFn: (data: { name: string; slug: string; description?: string }) =>
      wallsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['walls'] });
      setIsCreateModalOpen(false);
      setNewWall({ name: '', slug: '', description: '' });
      toast.success('Wall created successfully');
    },
    onError: () => {
      toast.error('Failed to create wall');
    },
  });
  
  const deleteMutation = useMutation({
    mutationFn: (slug: string) => wallsApi.delete(slug),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['walls'] });
      toast.success('Wall deleted');
    },
    onError: () => {
      toast.error('Failed to delete wall');
    },
  });
  
  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      name: newWall.name,
      slug: newWall.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
      description: newWall.description || undefined,
    });
  };
  
  const handleDelete = (wall: Wall) => {
    if (confirm(`Are you sure you want to delete "${wall.name}"? This cannot be undone.`)) {
      deleteMutation.mutate(wall.slug);
    }
  };
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }
  
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Walls</h1>
          <p className="text-gray-500 mt-1">Manage your social media walls</p>
        </div>
        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="bg-primary-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-primary-700 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Create Wall
        </button>
      </div>
      
      {/* Walls grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {walls?.length === 0 ? (
          <div className="col-span-full bg-white rounded-xl shadow-sm p-12 text-center border border-gray-100">
            <LayoutGrid className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No walls yet</h3>
            <p className="text-gray-500 mb-6">Create your first social wall to start aggregating content</p>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="bg-primary-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-primary-700 transition"
            >
              Create Wall
            </button>
          </div>
        ) : (
          walls?.map((wall) => (
            <div
              key={wall.id}
              className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition"
            >
              <div className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-gray-900">{wall.name}</h3>
                    <p className="text-sm text-gray-500">/wall/{wall.slug}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    wall.isActive 
                      ? 'bg-green-100 text-green-700' 
                      : 'bg-gray-100 text-gray-600'
                  }`}>
                    {wall.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                
                {wall.description && (
                  <p className="text-sm text-gray-600 mb-4 line-clamp-2">{wall.description}</p>
                )}
                
                <div className="flex items-center gap-4 text-sm text-gray-500">
                  <span>{wall.stats?.total ?? 0} posts</span>
                  <span>•</span>
                  <span className="text-yellow-600">{wall.stats?.pending ?? 0} pending</span>
                </div>
              </div>
              
              <div className="border-t border-gray-100 px-6 py-3 bg-gray-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/walls/${wall.slug}`}
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition"
                    title="Settings"
                  >
                    <Settings className="w-4 h-4" />
                  </Link>
                  <Link
                    to={`/walls/${wall.slug}/moderate`}
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition"
                    title="Moderate"
                  >
                    {wall.isPublic ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </Link>
                  <a
                    href={`/wall/${wall.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition"
                    title="View public wall"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
                <button
                  onClick={() => handleDelete(wall)}
                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      
      {/* Create modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Create New Wall</h2>
            
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Wall Name
                </label>
                <input
                  type="text"
                  value={newWall.name}
                  onChange={(e) => setNewWall({ ...newWall, name: e.target.value })}
                  required
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-gray-900"
                  placeholder="My Event Wall"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  URL Slug
                </label>
                <div className="flex items-center">
                  <span className="text-gray-500 mr-2">/wall/</span>
                  <input
                    type="text"
                    value={newWall.slug}
                    onChange={(e) => setNewWall({ 
                      ...newWall, 
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')
                    })}
                    required
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-gray-900"
                    placeholder="my-event"
                    pattern="[a-z0-9-]+"
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Description (optional)
                </label>
                <textarea
                  value={newWall.description}
                  onChange={(e) => setNewWall({ ...newWall, description: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-gray-900"
                  placeholder="A brief description of your wall"
                  rows={3}
                />
              </div>
              
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex-1 bg-primary-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-primary-700 transition disabled:opacity-50"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Wall'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
