// Type definitions for the application

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  settings: Record<string, unknown>;
  plan: 'free' | 'pro' | 'enterprise';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface User {
  id: string;
  organizationId: string;
  email: string;
  passwordHash: string;
  firstName?: string;
  lastName?: string;
  role: 'admin' | 'moderator' | 'viewer';
  avatarUrl?: string;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserWithoutPassword extends Omit<User, 'passwordHash'> {}

export interface WallSettings {
  columns: number;
  refreshInterval: number;
  showAuthor: boolean;
  showTimestamp: boolean;
  autoApprove: boolean;
  theme: 'light' | 'dark' | 'custom';
  layout: 'grid' | 'masonry' | 'list';
}

export interface Wall {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description?: string;
  isActive: boolean;
  isPublic: boolean;
  settings: WallSettings;
  customCss?: string;
  embedCode?: string;
  lastFetchAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface WallHashtag {
  id: string;
  wallId: string;
  hashtag: string;
  platform: Platform | 'all';
  isActive: boolean;
  createdAt: Date;
}

export type Platform = 'twitter' | 'instagram' | 'youtube';
export type PostStatus = 'pending' | 'approved' | 'rejected' | 'hidden';
export type MediaType = 'image' | 'video' | 'gif' | 'none';

export interface Post {
  id: string;
  wallId: string;
  
  // Platform identification
  platform: Platform;
  platformPostId: string;
  
  // Author information
  authorId?: string;
  authorUsername?: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  authorVerified: boolean;
  
  // Post content
  content?: string;
  contentHtml?: string;
  mediaType?: MediaType;
  mediaUrls: string[];
  thumbnailUrl?: string;
  
  // Engagement metrics
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  
  // Post metadata
  hashtags: string[];
  mentions: string[];
  urls: string[];
  language?: string;
  
  // Original post info
  originalUrl?: string;
  postedAt?: Date;
  
  // Moderation
  status: PostStatus;
  moderatedBy?: string;
  moderatedAt?: Date;
  moderationReason?: string;
  
  // Priority/Pinning
  isPinned: boolean;
  priority: number;
  
  // Timestamps
  fetchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ModerationLog {
  id: string;
  postId: string;
  userId?: string;
  action: 'approve' | 'reject' | 'hide' | 'pin' | 'unpin';
  previousStatus?: PostStatus;
  newStatus?: PostStatus;
  reason?: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface OAuthToken {
  id: string;
  organizationId: string;
  platform: Platform;
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  expiresAt?: Date;
  scopes: string[];
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

// API Response types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

// Request types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface CreateWallRequest {
  name: string;
  slug: string;
  description?: string;
  hashtags: string[];
  settings?: Partial<WallSettings>;
}

export interface UpdateWallRequest {
  name?: string;
  description?: string;
  isActive?: boolean;
  isPublic?: boolean;
  settings?: Partial<WallSettings>;
  customCss?: string;
}

export interface ModeratePostRequest {
  action: 'approve' | 'reject' | 'hide';
  reason?: string;
}

export interface CreateHashtagRequest {
  hashtag: string;
  platform: Platform | 'all';
}

// JWT Payload
export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  organizationId: string;
  iat?: number;
  exp?: number;
}

// Social Media API types
export interface TwitterPost {
  id: string;
  text: string;
  author_id: string;
  created_at: string;
  public_metrics?: {
    like_count: number;
    reply_count: number;
    retweet_count: number;
    quote_count: number;
  };
  attachments?: {
    media_keys?: string[];
  };
  entities?: {
    hashtags?: Array<{ tag: string }>;
    mentions?: Array<{ username: string }>;
    urls?: Array<{ expanded_url: string }>;
  };
}

export interface TwitterUser {
  id: string;
  username: string;
  name: string;
  profile_image_url?: string;
  verified?: boolean;
}

export interface YouTubeVideo {
  id: {
    videoId: string;
  };
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails: {
      default: { url: string };
      medium: { url: string };
      high: { url: string };
    };
  };
  statistics?: {
    viewCount: string;
    likeCount: string;
    commentCount: string;
  };
}

export interface InstagramPost {
  id: string;
  caption?: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_url?: string;
  permalink: string;
  thumbnail_url?: string;
  timestamp: string;
  username: string;
}

// Worker types
export interface FetchJobData {
  wallId: string;
  hashtags: string[];
  platforms: Platform[];
}

export interface FetchResult {
  platform: Platform;
  hashtag: string;
  postsFound: number;
  postsAdded: number;
  errors: string[];
}
