import { io, Socket } from 'socket.io-client';

const WS_URL = import.meta.env.VITE_WS_URL || '';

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

interface ModeratedPostData {
  postId: string;
  status: 'approved' | 'rejected';
}

class SocketService {
  private socket: Socket | null = null;
  private wallSlug: string | null = null;
  
  connect(): void {
    if (this.socket?.connected) return;
    
    this.socket = io(WS_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
    
    this.socket.on('connect', () => {
      console.log('Socket connected');
      
      // Rejoin wall room if we were connected before
      if (this.wallSlug) {
        this.joinWall(this.wallSlug);
      }
    });
    
    this.socket.on('disconnect', () => {
      console.log('Socket disconnected');
    });
    
    this.socket.on('connect_error', (error) => {
      console.error('Socket connection error:', error);
    });
  }
  
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
  
  joinWall(slug: string): void {
    this.wallSlug = slug;
    this.socket?.emit('join-wall', slug);
  }
  
  leaveWall(slug: string): void {
    this.socket?.emit('leave-wall', slug);
    if (this.wallSlug === slug) {
      this.wallSlug = null;
    }
  }
  
  onNewPosts(callback: (posts: Post[]) => void): () => void {
    this.socket?.on('new-posts', callback);
    return () => {
      this.socket?.off('new-posts', callback);
    };
  }
  
  onNewPost(callback: (post: Post) => void): () => void {
    this.socket?.on('new-post', callback);
    return () => {
      this.socket?.off('new-post', callback);
    };
  }
  
  onPostModerated(callback: (data: ModeratedPostData) => void): () => void {
    this.socket?.on('post-moderated', callback);
    return () => {
      this.socket?.off('post-moderated', callback);
    };
  }
}

export const socketService = new SocketService();
export default socketService;
