import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    
    // If error is 401 and we haven't tried to refresh yet
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      
      try {
        // Try to refresh token - this is handled by the auth store
        const { useAuthStore } = await import('../stores/authStore');
        await useAuthStore.getState().refreshAccessToken();
        
        // Retry the original request
        return api(originalRequest);
      } catch {
        // Refresh failed, logout user
        const { useAuthStore } = await import('../stores/authStore');
        useAuthStore.getState().logout();
      }
    }
    
    return Promise.reject(error);
  }
);

// API methods
export const authApi = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  logout: () => api.post('/auth/logout'),
  refresh: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),
  me: () => api.get('/auth/me'),
};

export const wallsApi = {
  getAll: () => api.get('/walls'),
  getBySlug: (slug: string) => api.get(`/walls/${slug}`),
  create: (data: { name: string; slug: string; description?: string; hashtags?: string[] }) =>
    api.post('/walls', data),
  update: (slug: string, data: Record<string, unknown>) =>
    api.put(`/walls/${slug}`, data),
  delete: (slug: string) => api.delete(`/walls/${slug}`),
  
  // Hashtags
  getHashtags: (slug: string) => api.get(`/walls/${slug}/hashtags`),
  addHashtag: (slug: string, hashtag: string, platform: string = 'all') =>
    api.post(`/walls/${slug}/hashtags`, { hashtag, platform }),
  removeHashtag: (slug: string, hashtagId: string) =>
    api.delete(`/walls/${slug}/hashtags/${hashtagId}`),
  
  // Posts
  getPosts: (slug: string, params?: Record<string, unknown>) =>
    api.get(`/walls/${slug}/posts`, { params }),
};

export const postsApi = {
  getAll: (params?: Record<string, unknown>) =>
    api.get('/posts', { params }),
  getByWall: (wallId: string, params?: Record<string, unknown>) =>
    api.get(`/walls/${wallId}/posts`, { params }),
  getById: (id: string) => api.get(`/posts/${id}`),
  moderate: (id: string, action: 'approve' | 'reject' | 'hide', reason?: string) =>
    api.post(`/posts/${id}/moderate`, { action, reason }),
  pin: (id: string, isPinned: boolean) =>
    api.post(`/posts/${id}/pin`, { isPinned }),
  delete: (id: string) => api.delete(`/posts/${id}`),
  bulkModerate: (postIds: string[], action: 'approve' | 'reject' | 'hide', reason?: string) =>
    api.post('/posts/bulk/moderate', { postIds, action, reason }),
};

export default api;
