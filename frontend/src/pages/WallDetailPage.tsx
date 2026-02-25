import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { wallsApi } from '../lib/api';

export default function WallDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  
  const { data: wall, isLoading } = useQuery({
    queryKey: ['wall', slug],
    queryFn: async () => {
      const response = await wallsApi.getBySlug(slug!);
      return response.data.data;
    },
    enabled: !!slug,
  });
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }
  
  if (!wall) {
    return <div className="text-center p-8">Wall not found</div>;
  }
  
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">{wall.name}</h1>
      <p className="text-gray-500">Wall settings and configuration</p>
      
      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        <h2 className="text-lg font-semibold mb-4">Wall Information</h2>
        <dl className="space-y-4">
          <div>
            <dt className="text-sm text-gray-500">Public URL</dt>
            <dd className="mt-1">
              <a 
                href={`/wall/${wall.slug}`} 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-primary-600 hover:text-primary-700"
              >
                {window.location.origin}/wall/{wall.slug}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-gray-500">Status</dt>
            <dd className="mt-1">
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                wall.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
              }`}>
                {wall.isActive ? 'Active' : 'Inactive'}
              </span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
