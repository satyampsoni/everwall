import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { wallsApi } from '../lib/api';
import { 
  LayoutGrid, 
  Users, 
  MessageSquare, 
  TrendingUp,
  CheckCircle,
  Clock,
  XCircle 
} from 'lucide-react';

interface Wall {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  stats?: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
}

export default function DashboardPage() {
  const { data: walls, isLoading } = useQuery({
    queryKey: ['walls'],
    queryFn: async () => {
      const response = await wallsApi.getAll();
      return response.data.data as Wall[];
    },
  });
  
  const totalStats = walls?.reduce(
    (acc, wall) => ({
      total: acc.total + (wall.stats?.total ?? 0),
      pending: acc.pending + (wall.stats?.pending ?? 0),
      approved: acc.approved + (wall.stats?.approved ?? 0),
      rejected: acc.rejected + (wall.stats?.rejected ?? 0),
    }),
    { total: 0, pending: 0, approved: 0, rejected: 0 }
  ) ?? { total: 0, pending: 0, approved: 0, rejected: 0 };
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }
  
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500 mt-1">Overview of your social walls</p>
      </div>
      
      {/* Stats cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Total Walls</p>
              <p className="text-3xl font-bold text-gray-900">{walls?.length ?? 0}</p>
            </div>
            <div className="bg-blue-100 p-3 rounded-full">
              <LayoutGrid className="w-6 h-6 text-blue-600" />
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Total Posts</p>
              <p className="text-3xl font-bold text-gray-900">{totalStats.total}</p>
            </div>
            <div className="bg-purple-100 p-3 rounded-full">
              <MessageSquare className="w-6 h-6 text-purple-600" />
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Pending Review</p>
              <p className="text-3xl font-bold text-yellow-600">{totalStats.pending}</p>
            </div>
            <div className="bg-yellow-100 p-3 rounded-full">
              <Clock className="w-6 h-6 text-yellow-600" />
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">Approved</p>
              <p className="text-3xl font-bold text-green-600">{totalStats.approved}</p>
            </div>
            <div className="bg-green-100 p-3 rounded-full">
              <CheckCircle className="w-6 h-6 text-green-600" />
            </div>
          </div>
        </div>
      </div>
      
      {/* Walls list */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Your Walls</h2>
            <Link
              to="/walls"
              className="text-sm text-primary-600 hover:text-primary-700 font-medium"
            >
              View all →
            </Link>
          </div>
        </div>
        
        <div className="divide-y divide-gray-100">
          {walls?.length === 0 ? (
            <div className="p-8 text-center">
              <LayoutGrid className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No walls created yet</p>
              <Link
                to="/walls"
                className="inline-block mt-4 text-primary-600 hover:text-primary-700 font-medium"
              >
                Create your first wall
              </Link>
            </div>
          ) : (
            walls?.slice(0, 5).map((wall) => (
              <Link
                key={wall.id}
                to={`/walls/${wall.slug}`}
                className="flex items-center justify-between p-4 hover:bg-gray-50 transition"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-3 h-3 rounded-full ${wall.isActive ? 'bg-green-500' : 'bg-gray-300'}`} />
                  <div>
                    <p className="font-medium text-gray-900">{wall.name}</p>
                    <p className="text-sm text-gray-500">/wall/{wall.slug}</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-6">
                  <div className="flex items-center gap-2 text-sm">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    <span className="text-gray-600">{wall.stats?.approved ?? 0}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Clock className="w-4 h-4 text-yellow-500" />
                    <span className="text-gray-600">{wall.stats?.pending ?? 0}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <XCircle className="w-4 h-4 text-red-500" />
                    <span className="text-gray-600">{wall.stats?.rejected ?? 0}</span>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
      
      {/* Quick stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-primary-600" />
            Platform Distribution
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">Twitter/X</span>
              <span className="font-medium text-gray-900">Coming soon</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">YouTube</span>
              <span className="font-medium text-gray-900">Coming soon</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">Instagram</span>
              <span className="font-medium text-gray-900">Coming soon</span>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-primary-600" />
            Quick Actions
          </h3>
          <div className="space-y-3">
            <Link
              to="/walls"
              className="block w-full text-left px-4 py-2 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 transition"
            >
              Create new wall
            </Link>
            {walls && walls.length > 0 && walls[0]?.stats?.pending && walls[0].stats.pending > 0 && (
              <Link
                to={`/walls/${walls[0].slug}/moderate`}
                className="block w-full text-left px-4 py-2 rounded-lg bg-yellow-50 hover:bg-yellow-100 text-yellow-700 transition"
              >
                Moderate pending posts ({walls[0].stats.pending})
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
