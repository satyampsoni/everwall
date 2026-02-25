import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { getCache, setCache, incrementCache } from '../utils/redis.js';
import { TwitterPost, TwitterUser, Platform } from '../types/index.js';
import { CreatePostData } from './postService.js';

// Rate limiter helper
async function checkRateLimit(platform: string, limit: number, windowMs: number): Promise<boolean> {
  const key = `rate-limit:${platform}:${Math.floor(Date.now() / windowMs)}`;
  const count = await incrementCache(key);
  
  if (count === 1) {
    // Set expiry on first request in window
    const { redis } = await import('../utils/redis.js');
    await redis.expire(key, Math.ceil(windowMs / 1000));
  }
  
  return count <= limit;
}

// ===========================================
// Twitter/X API Service
// ===========================================

interface TwitterSearchResponse {
  data?: TwitterPost[];
  includes?: {
    users?: TwitterUser[];
    media?: Array<{
      media_key: string;
      type: string;
      url?: string;
      preview_image_url?: string;
    }>;
  };
  meta?: {
    newest_id?: string;
    oldest_id?: string;
    result_count?: number;
    next_token?: string;
  };
}

export async function fetchTwitterPosts(
  hashtag: string,
  wallId: string,
  maxResults: number = 20
): Promise<CreatePostData[]> {
  if (!config.social.twitter.bearerToken) {
    logger.warn('Twitter bearer token not configured');
    return [];
  }
  
  // Check rate limit (450 requests per 15 minutes)
  const canProceed = await checkRateLimit('twitter', 450, 15 * 60 * 1000);
  if (!canProceed) {
    logger.warn('Twitter rate limit reached');
    return [];
  }
  
  // Check cache first
  const cacheKey = `twitter:search:${hashtag}:${maxResults}`;
  const cached = await getCache<CreatePostData[]>(cacheKey);
  if (cached) {
    return cached.map(post => ({ ...post, wallId }));
  }
  
  try {
    const searchQuery = encodeURIComponent(`${hashtag} -is:retweet -is:reply lang:en`);
    const url = `https://api.twitter.com/2/tweets/search/recent?query=${searchQuery}&max_results=${maxResults}&tweet.fields=created_at,public_metrics,entities,attachments&expansions=author_id,attachments.media_keys&user.fields=name,username,profile_image_url,verified&media.fields=url,preview_image_url,type`;
    
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${config.social.twitter.bearerToken}`,
        'Content-Type': 'application/json',
      },
    });
    
    if (!response.ok) {
      if (response.status === 429) {
        logger.warn('Twitter API rate limited');
        return [];
      }
      throw new Error(`Twitter API error: ${response.status}`);
    }
    
    const data: TwitterSearchResponse = await response.json() as TwitterSearchResponse;
    
    if (!data.data) {
      return [];
    }
    
    // Create user lookup map
    const users = new Map<string, TwitterUser>();
    data.includes?.users?.forEach(user => users.set(user.id, user));
    
    // Create media lookup map
    const media = new Map<string, { type: string; url?: string; preview_image_url?: string }>();
    data.includes?.media?.forEach(m => media.set(m.media_key, m));
    
    const posts: CreatePostData[] = data.data.map(tweet => {
      const author = users.get(tweet.author_id);
      const tweetMedia = tweet.attachments?.media_keys?.map(key => media.get(key)).filter(Boolean) ?? [];
      
      const hashtags = tweet.entities?.hashtags?.map(h => `#${h.tag}`) ?? [];
      const mentions = tweet.entities?.mentions?.map(m => `@${m.username}`) ?? [];
      const urls = tweet.entities?.urls?.map(u => u.expanded_url) ?? [];
      
      let mediaType: string = 'none';
      const mediaUrls: string[] = [];
      
      if (tweetMedia.length > 0) {
        const firstMedia = tweetMedia[0];
        mediaType = firstMedia?.type === 'video' ? 'video' : 'image';
        tweetMedia.forEach(m => {
          if (m?.url) mediaUrls.push(m.url);
          else if (m?.preview_image_url) mediaUrls.push(m.preview_image_url);
        });
      }
      
      return {
        wallId,
        platform: 'twitter' as Platform,
        platformPostId: tweet.id,
        authorId: tweet.author_id,
        authorUsername: author?.username,
        authorDisplayName: author?.name,
        authorAvatarUrl: author?.profile_image_url,
        authorVerified: author?.verified ?? false,
        content: tweet.text,
        mediaType,
        mediaUrls,
        likesCount: tweet.public_metrics?.like_count ?? 0,
        commentsCount: tweet.public_metrics?.reply_count ?? 0,
        sharesCount: (tweet.public_metrics?.retweet_count ?? 0) + (tweet.public_metrics?.quote_count ?? 0),
        hashtags,
        mentions,
        urls,
        originalUrl: `https://twitter.com/${author?.username}/status/${tweet.id}`,
        postedAt: new Date(tweet.created_at),
      };
    });
    
    // Cache results for 5 minutes
    await setCache(cacheKey, posts, 300);
    
    return posts;
  } catch (error) {
    logger.error('Twitter fetch error:', error);
    return [];
  }
}

// ===========================================
// YouTube Data API Service
// ===========================================

interface YouTubeSearchResponse {
  items?: Array<{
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
  }>;
  pageInfo?: {
    totalResults: number;
  };
}

interface YouTubeVideoResponse {
  items?: Array<{
    id: string;
    statistics: {
      viewCount: string;
      likeCount: string;
      commentCount: string;
    };
  }>;
}

export async function fetchYouTubePosts(
  hashtag: string,
  wallId: string,
  maxResults: number = 10
): Promise<CreatePostData[]> {
  if (!config.social.youtube.apiKey) {
    logger.warn('YouTube API key not configured');
    return [];
  }
  
  // Check rate limit (100 requests per hour for search - costs 100 units each)
  const canProceed = await checkRateLimit('youtube', 100, 60 * 60 * 1000);
  if (!canProceed) {
    logger.warn('YouTube rate limit reached');
    return [];
  }
  
  // Check cache first
  const cacheKey = `youtube:search:${hashtag}:${maxResults}`;
  const cached = await getCache<CreatePostData[]>(cacheKey);
  if (cached) {
    return cached.map(post => ({ ...post, wallId }));
  }
  
  try {
    const searchQuery = encodeURIComponent(hashtag);
    const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${searchQuery}&type=video&maxResults=${maxResults}&order=date&key=${config.social.youtube.apiKey}`;
    
    const searchResponse = await fetch(searchUrl);
    
    if (!searchResponse.ok) {
      if (searchResponse.status === 403) {
        logger.warn('YouTube API quota exceeded');
        return [];
      }
      throw new Error(`YouTube API error: ${searchResponse.status}`);
    }
    
    const searchData: YouTubeSearchResponse = await searchResponse.json() as YouTubeSearchResponse;
    
    if (!searchData.items || searchData.items.length === 0) {
      return [];
    }
    
    // Get video statistics (costs 1 unit per 50 videos)
    const videoIds = searchData.items.map(item => item.id.videoId).join(',');
    const statsUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${videoIds}&key=${config.social.youtube.apiKey}`;
    
    const statsResponse = await fetch(statsUrl);
    const statsData: YouTubeVideoResponse = statsResponse.ok 
      ? await statsResponse.json() as YouTubeVideoResponse 
      : { items: [] };
    
    const statsMap = new Map<string, { views: number; likes: number; comments: number }>();
    statsData.items?.forEach(item => {
      statsMap.set(item.id, {
        views: parseInt(item.statistics.viewCount ?? '0', 10),
        likes: parseInt(item.statistics.likeCount ?? '0', 10),
        comments: parseInt(item.statistics.commentCount ?? '0', 10),
      });
    });
    
    const posts: CreatePostData[] = searchData.items.map(item => {
      const stats = statsMap.get(item.id.videoId);
      
      // Extract hashtags from title and description
      const hashtagRegex = /#[\w]+/g;
      const titleHashtags = item.snippet.title.match(hashtagRegex) ?? [];
      const descHashtags = item.snippet.description.match(hashtagRegex) ?? [];
      const allHashtags = [...new Set([...titleHashtags, ...descHashtags])];
      
      return {
        wallId,
        platform: 'youtube' as Platform,
        platformPostId: item.id.videoId,
        authorId: item.snippet.channelId,
        authorUsername: item.snippet.channelId,
        authorDisplayName: item.snippet.channelTitle,
        content: item.snippet.title,
        mediaType: 'video',
        mediaUrls: [`https://www.youtube.com/watch?v=${item.id.videoId}`],
        thumbnailUrl: item.snippet.thumbnails.high?.url ?? item.snippet.thumbnails.medium?.url,
        viewsCount: stats?.views ?? 0,
        likesCount: stats?.likes ?? 0,
        commentsCount: stats?.comments ?? 0,
        hashtags: allHashtags,
        originalUrl: `https://www.youtube.com/watch?v=${item.id.videoId}`,
        postedAt: new Date(item.snippet.publishedAt),
      };
    });
    
    // Cache results for 30 minutes (YouTube data changes less frequently)
    await setCache(cacheKey, posts, 1800);
    
    return posts;
  } catch (error) {
    logger.error('YouTube fetch error:', error);
    return [];
  }
}

// ===========================================
// Instagram API Service
// ===========================================

/**
 * Instagram API Notes:
 * 
 * Instagram's API has significant limitations:
 * 
 * 1. Instagram Basic Display API:
 *    - Only accesses the authenticated user's own media
 *    - Cannot search public posts by hashtag
 *    - Limited to user's own content
 * 
 * 2. Instagram Graph API (Business/Creator accounts):
 *    - Requires Facebook Business account linked to Instagram
 *    - Hashtag Search requires a Business account
 *    - Limited to 30 unique hashtags per 7-day rolling period
 *    - Each hashtag search is rate-limited
 * 
 * For production use, you need:
 * - Facebook Developer account
 * - Facebook App with Instagram Graph API enabled
 * - Instagram Business or Creator account
 * - Facebook Page linked to Instagram account
 * 
 * The Instagram Graph API flow:
 * 1. Get User Access Token via Facebook Login
 * 2. Exchange for Long-lived Token (60 days)
 * 3. Get Instagram Business Account ID
 * 4. Search for Hashtag ID: GET /ig_hashtag_search?user_id={user-id}&q={hashtag}
 * 5. Get Recent Media: GET /{hashtag-id}/recent_media?user_id={user-id}&fields=...
 */

interface InstagramHashtagSearchResponse {
  data?: Array<{
    id: string;
  }>;
}

interface InstagramMediaResponse {
  data?: Array<{
    id: string;
    caption?: string;
    media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
    media_url?: string;
    permalink: string;
    thumbnail_url?: string;
    timestamp: string;
    username: string;
    like_count?: number;
    comments_count?: number;
  }>;
  paging?: {
    cursors: {
      after: string;
      before: string;
    };
    next?: string;
  };
}

export async function fetchInstagramPosts(
  hashtag: string,
  wallId: string,
  maxResults: number = 20
): Promise<CreatePostData[]> {
  if (!config.social.instagram.accessToken) {
    logger.warn('Instagram access token not configured');
    return [];
  }
  
  // Check rate limit (200 requests per hour)
  const canProceed = await checkRateLimit('instagram', 200, 60 * 60 * 1000);
  if (!canProceed) {
    logger.warn('Instagram rate limit reached');
    return [];
  }
  
  // Check cache first
  const cacheKey = `instagram:search:${hashtag}:${maxResults}`;
  const cached = await getCache<CreatePostData[]>(cacheKey);
  if (cached) {
    return cached.map(post => ({ ...post, wallId }));
  }
  
  try {
    // First, get the hashtag ID
    const cleanHashtag = hashtag.replace('#', '');
    const hashtagSearchUrl = `https://graph.facebook.com/v18.0/ig_hashtag_search?user_id=${config.social.instagram.appId}&q=${encodeURIComponent(cleanHashtag)}&access_token=${config.social.instagram.accessToken}`;
    
    const hashtagResponse = await fetch(hashtagSearchUrl);
    
    if (!hashtagResponse.ok) {
      throw new Error(`Instagram hashtag search error: ${hashtagResponse.status}`);
    }
    
    const hashtagData: InstagramHashtagSearchResponse = await hashtagResponse.json() as InstagramHashtagSearchResponse;
    
    if (!hashtagData.data || hashtagData.data.length === 0) {
      logger.warn(`No Instagram hashtag found for: ${hashtag}`);
      return [];
    }
    
    const hashtagId = hashtagData.data[0]?.id;
    if (!hashtagId) {
      return [];
    }
    
    // Get recent media for the hashtag
    const mediaUrl = `https://graph.facebook.com/v18.0/${hashtagId}/recent_media?user_id=${config.social.instagram.appId}&fields=id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,username,like_count,comments_count&limit=${maxResults}&access_token=${config.social.instagram.accessToken}`;
    
    const mediaResponse = await fetch(mediaUrl);
    
    if (!mediaResponse.ok) {
      throw new Error(`Instagram media fetch error: ${mediaResponse.status}`);
    }
    
    const mediaData: InstagramMediaResponse = await mediaResponse.json() as InstagramMediaResponse;
    
    if (!mediaData.data) {
      return [];
    }
    
    const posts: CreatePostData[] = mediaData.data.map(item => {
      // Extract hashtags from caption
      const hashtagRegex = /#[\w]+/g;
      const hashtags = item.caption?.match(hashtagRegex) ?? [];
      
      // Extract mentions from caption
      const mentionRegex = /@[\w]+/g;
      const mentions = item.caption?.match(mentionRegex) ?? [];
      
      let mediaType: string;
      switch (item.media_type) {
        case 'VIDEO':
          mediaType = 'video';
          break;
        case 'IMAGE':
        case 'CAROUSEL_ALBUM':
        default:
          mediaType = 'image';
          break;
      }
      
      return {
        wallId,
        platform: 'instagram' as Platform,
        platformPostId: item.id,
        authorUsername: item.username,
        authorDisplayName: item.username,
        content: item.caption,
        mediaType,
        mediaUrls: item.media_url ? [item.media_url] : [],
        thumbnailUrl: item.thumbnail_url ?? item.media_url,
        likesCount: item.like_count ?? 0,
        commentsCount: item.comments_count ?? 0,
        hashtags,
        mentions,
        originalUrl: item.permalink,
        postedAt: new Date(item.timestamp),
      };
    });
    
    // Cache results for 15 minutes
    await setCache(cacheKey, posts, 900);
    
    return posts;
  } catch (error) {
    logger.error('Instagram fetch error:', error);
    return [];
  }
}

// ===========================================
// Unified Fetch Function
// ===========================================

export async function fetchPostsFromPlatform(
  platform: Platform,
  hashtag: string,
  wallId: string,
  maxResults: number = 20
): Promise<CreatePostData[]> {
  switch (platform) {
    case 'twitter':
      if (config.features.enableTwitter) {
        return fetchTwitterPosts(hashtag, wallId, maxResults);
      }
      break;
    case 'youtube':
      if (config.features.enableYoutube) {
        return fetchYouTubePosts(hashtag, wallId, maxResults);
      }
      break;
    case 'instagram':
      if (config.features.enableInstagram) {
        return fetchInstagramPosts(hashtag, wallId, maxResults);
      }
      break;
  }
  return [];
}
