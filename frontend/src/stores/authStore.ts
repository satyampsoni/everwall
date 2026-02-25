import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '../lib/api';

interface User {
  id: string;
  email: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  role: string;
  organizationId: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAccessToken: () => Promise<void>;
  setUser: (user: User | null) => void;
  initialize: () => Promise<void>;
}

// Demo user for testing without backend
const DEMO_USER: User = {
  id: 'demo-1',
  email: 'admin@hashtagwall.com',
  name: 'Demo Admin',
  firstName: 'Demo',
  lastName: 'Admin',
  role: 'admin',
  organizationId: 'demo-org-1',
};
const DEMO_EMAIL = 'admin@hashtagwall.com';
const DEMO_PASSWORD = 'demo123';

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: true,
      
      login: async (email: string, password: string) => {
        // Demo login (works without backend)
        if (email === DEMO_EMAIL && password === DEMO_PASSWORD) {
          set({
            user: DEMO_USER,
            accessToken: 'demo-token',
            refreshToken: 'demo-refresh-token',
            isAuthenticated: true,
            isLoading: false,
          });
          return;
        }

        // Real API login
        const response = await api.post('/auth/login', { email, password });
        const { user, accessToken, refreshToken } = response.data.data;
        
        set({
          user,
          accessToken,
          refreshToken,
          isAuthenticated: true,
          isLoading: false,
        });
        
        // Set token in API client
        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
      },
      
      logout: async () => {
        const { accessToken } = get();
        
        // Skip API call for demo token
        if (accessToken !== 'demo-token') {
          try {
            await api.post('/auth/logout');
          } catch {
            // Ignore errors during logout
          }
        }
        
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isAuthenticated: false,
          isLoading: false,
        });
        
        delete api.defaults.headers.common['Authorization'];
      },
      
      refreshAccessToken: async () => {
        const { refreshToken } = get();
        
        // Skip for demo token
        if (refreshToken === 'demo-refresh-token') {
          return;
        }
        
        if (!refreshToken) {
          throw new Error('No refresh token');
        }
        
        const response = await api.post('/auth/refresh', { refreshToken });
        const { accessToken: newAccessToken, refreshToken: newRefreshToken } = response.data.data;
        
        set({
          accessToken: newAccessToken,
          refreshToken: newRefreshToken,
        });
        
        api.defaults.headers.common['Authorization'] = `Bearer ${newAccessToken}`;
      },
      
      setUser: (user) => set({ user }),
      
      initialize: async () => {
        const { accessToken, refreshToken } = get();
        
        if (!accessToken || !refreshToken) {
          set({ isLoading: false });
          return;
        }
        
        // Set token in API client
        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        
        try {
          // Verify token by fetching current user
          const response = await api.get('/auth/me');
          set({
            user: response.data.data,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch {
          // Try to refresh token
          try {
            await get().refreshAccessToken();
            const response = await api.get('/auth/me');
            set({
              user: response.data.data,
              isAuthenticated: true,
              isLoading: false,
            });
          } catch {
            // Clear auth state
            set({
              user: null,
              accessToken: null,
              refreshToken: null,
              isAuthenticated: false,
              isLoading: false,
            });
            delete api.defaults.headers.common['Authorization'];
          }
        }
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
    }
  )
);

// Initialize auth on app load
if (typeof window !== 'undefined') {
  useAuthStore.getState().initialize();
}
