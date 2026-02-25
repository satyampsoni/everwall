import { query, transaction } from '../database/connection.js';
import { Post, PostStatus, Platform, PaginatedResponse } from '../types/index.js';
import { logger } from '../utils/logger.js';
import { getCache, setCache, deleteCachePattern } from '../utils/redis.js';

interface PostRow {
  id: string;
  wall_id: string;
  platform: Platform;
  platform_post_id: string;
  author_id: string | null;
  author_username: string | null;
  author_display_name: string | null;
  author_avatar_url: string | null;
  author_verified: boolean;
  content: string | null;
  content_html: string | null;
  media_type: string | null;
  media_urls: string[];
  thumbnail_url: string | null;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  views_count: number;
  hashtags: string[];
  mentions: string[];
  urls: string[];
  language: string | null;
  original_url: string | null;
  posted_at: Date | null;
  status: PostStatus;
  moderated_by: string | null;
  moderated_at: Date | null;
  moderation_reason: string | null;
  is_pinned: boolean;
  priority: number;
  fetched_at: Date;
  created_at: Date;
  updated_at: Date;
}

function mapRowToPost(row: PostRow): Post {
  return {
    id: row.id,
    wallId: row.wall_id,
    platform: row.platform,
    platformPostId: row.platform_post_id,
    authorId: row.author_id ?? undefined,
    authorUsername: row.author_username ?? undefined,
    authorDisplayName: row.author_display_name ?? undefined,
    authorAvatarUrl: row.author_avatar_url ?? undefined,
    authorVerified: row.author_verified,
    content: row.content ?? undefined,
    contentHtml: row.content_html ?? undefined,
    mediaType: row.media_type as Post['mediaType'],
    mediaUrls: row.media_urls ?? [],
    thumbnailUrl: row.thumbnail_url ?? undefined,
    likesCount: row.likes_count,
    commentsCount: row.comments_count,
    sharesCount: row.shares_count,
    viewsCount: row.views_count,
    hashtags: row.hashtags ?? [],
    mentions: row.mentions ?? [],
    urls: row.urls ?? [],
    language: row.language ?? undefined,
    originalUrl: row.original_url ?? undefined,
    postedAt: row.posted_at ?? undefined,
    status: row.status,
    moderatedBy: row.moderated_by ?? undefined,
    moderatedAt: row.moderated_at ?? undefined,
    moderationReason: row.moderation_reason ?? undefined,
    isPinned: row.is_pinned,
    priority: row.priority,
    fetchedAt: row.fetched_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface GetPostsOptions {
  wallId: string;
  status?: PostStatus | PostStatus[];
  platform?: Platform;
  hashtag?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: 'created_at' | 'posted_at' | 'likes_count' | 'priority';
  sortOrder?: 'asc' | 'desc';
}

export async function getPosts(options: GetPostsOptions): Promise<PaginatedResponse<Post>> {
  const {
    wallId,
    status,
    platform,
    hashtag,
    search,
    page = 1,
    limit = 20,
    sortBy = 'posted_at',
    sortOrder = 'desc',
  } = options;
  
  // Build cache key
  const cacheKey = `posts:${wallId}:${JSON.stringify(options)}`;
  
  // Try cache first (only for approved posts without search)
  if (status === 'approved' && !search) {
    const cached = await getCache<PaginatedResponse<Post>>(cacheKey);
    if (cached) {
      return cached;
    }
  }
  
  // Build query
  const conditions: string[] = ['wall_id = $1'];
  const params: unknown[] = [wallId];
  let paramIndex = 2;
  
  if (status) {
    if (Array.isArray(status)) {
      conditions.push(`status = ANY($${paramIndex})`);
      params.push(status);
    } else {
      conditions.push(`status = $${paramIndex}`);
      params.push(status);
    }
    paramIndex++;
  }
  
  if (platform) {
    conditions.push(`platform = $${paramIndex}`);
    params.push(platform);
    paramIndex++;
  }
  
  if (hashtag) {
    conditions.push(`hashtags @> $${paramIndex}::jsonb`);
    params.push(JSON.stringify([hashtag]));
    paramIndex++;
  }
  
  if (search) {
    conditions.push(`to_tsvector('english', COALESCE(content, '')) @@ plainto_tsquery('english', $${paramIndex})`);
    params.push(search);
    paramIndex++;
  }
  
  const whereClause = conditions.join(' AND ');
  const offset = (page - 1) * limit;
  
  // Get total count
  const countResult = await query<{ count: string }>(
    `SELECT COUNT(*) as count FROM posts WHERE ${whereClause}`,
    params
  );
  const total = parseInt(countResult.rows[0]?.count ?? '0', 10);
  
  // Get posts
  const validSortColumns = ['created_at', 'posted_at', 'likes_count', 'priority'];
  const sortColumn = validSortColumns.includes(sortBy) ? sortBy : 'posted_at';
  const order = sortOrder === 'asc' ? 'ASC' : 'DESC';
  
  const result = await query<PostRow>(
    `SELECT * FROM posts 
     WHERE ${whereClause} 
     ORDER BY is_pinned DESC, ${sortColumn} ${order}
     LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...params, limit, offset]
  );
  
  const totalPages = Math.ceil(total / limit);
  
  const response: PaginatedResponse<Post> = {
    items: result.rows.map(mapRowToPost),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
  
  // Cache approved posts
  if (status === 'approved' && !search) {
    await setCache(cacheKey, response, 60); // 1 minute cache
  }
  
  return response;
}

export async function getPostById(id: string): Promise<Post | null> {
  const result = await query<PostRow>(
    'SELECT * FROM posts WHERE id = $1',
    [id]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  return mapRowToPost(result.rows[0] as PostRow);
}

export interface CreatePostData {
  wallId: string;
  platform: Platform;
  platformPostId: string;
  authorId?: string;
  authorUsername?: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  authorVerified?: boolean;
  content?: string;
  contentHtml?: string;
  mediaType?: string;
  mediaUrls?: string[];
  thumbnailUrl?: string;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  viewsCount?: number;
  hashtags?: string[];
  mentions?: string[];
  urls?: string[];
  language?: string;
  originalUrl?: string;
  postedAt?: Date;
  status?: PostStatus;
}

export async function createPost(data: CreatePostData): Promise<Post> {
  const result = await query<PostRow>(
    `INSERT INTO posts (
      wall_id, platform, platform_post_id,
      author_id, author_username, author_display_name, author_avatar_url, author_verified,
      content, content_html, media_type, media_urls, thumbnail_url,
      likes_count, comments_count, shares_count, views_count,
      hashtags, mentions, urls, language,
      original_url, posted_at, status
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24
    )
    ON CONFLICT (wall_id, platform, platform_post_id) 
    DO UPDATE SET
      likes_count = EXCLUDED.likes_count,
      comments_count = EXCLUDED.comments_count,
      shares_count = EXCLUDED.shares_count,
      views_count = EXCLUDED.views_count,
      updated_at = NOW()
    RETURNING *`,
    [
      data.wallId,
      data.platform,
      data.platformPostId,
      data.authorId ?? null,
      data.authorUsername ?? null,
      data.authorDisplayName ?? null,
      data.authorAvatarUrl ?? null,
      data.authorVerified ?? false,
      data.content ?? null,
      data.contentHtml ?? null,
      data.mediaType ?? 'none',
      JSON.stringify(data.mediaUrls ?? []),
      data.thumbnailUrl ?? null,
      data.likesCount ?? 0,
      data.commentsCount ?? 0,
      data.sharesCount ?? 0,
      data.viewsCount ?? 0,
      JSON.stringify(data.hashtags ?? []),
      JSON.stringify(data.mentions ?? []),
      JSON.stringify(data.urls ?? []),
      data.language ?? null,
      data.originalUrl ?? null,
      data.postedAt ?? null,
      data.status ?? 'pending',
    ]
  );
  
  // Invalidate cache
  await deleteCachePattern(`posts:${data.wallId}:*`);
  
  return mapRowToPost(result.rows[0] as PostRow);
}

export async function createPostsBatch(posts: CreatePostData[]): Promise<number> {
  if (posts.length === 0) return 0;
  
  let created = 0;
  
  await transaction(async (client) => {
    for (const post of posts) {
      try {
        await client.query(
          `INSERT INTO posts (
            wall_id, platform, platform_post_id,
            author_id, author_username, author_display_name, author_avatar_url, author_verified,
            content, content_html, media_type, media_urls, thumbnail_url,
            likes_count, comments_count, shares_count, views_count,
            hashtags, mentions, urls, language,
            original_url, posted_at, status
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24
          )
          ON CONFLICT (wall_id, platform, platform_post_id) 
          DO UPDATE SET
            likes_count = EXCLUDED.likes_count,
            comments_count = EXCLUDED.comments_count,
            shares_count = EXCLUDED.shares_count,
            views_count = EXCLUDED.views_count,
            updated_at = NOW()`,
          [
            post.wallId,
            post.platform,
            post.platformPostId,
            post.authorId ?? null,
            post.authorUsername ?? null,
            post.authorDisplayName ?? null,
            post.authorAvatarUrl ?? null,
            post.authorVerified ?? false,
            post.content ?? null,
            post.contentHtml ?? null,
            post.mediaType ?? 'none',
            JSON.stringify(post.mediaUrls ?? []),
            post.thumbnailUrl ?? null,
            post.likesCount ?? 0,
            post.commentsCount ?? 0,
            post.sharesCount ?? 0,
            post.viewsCount ?? 0,
            JSON.stringify(post.hashtags ?? []),
            JSON.stringify(post.mentions ?? []),
            JSON.stringify(post.urls ?? []),
            post.language ?? null,
            post.originalUrl ?? null,
            post.postedAt ?? null,
            post.status ?? 'pending',
          ]
        );
        created++;
      } catch (error) {
        logger.error('Error creating post:', error);
      }
    }
  });
  
  // Invalidate cache for affected walls
  const wallIds = [...new Set(posts.map(p => p.wallId))];
  for (const wallId of wallIds) {
    await deleteCachePattern(`posts:${wallId}:*`);
  }
  
  return created;
}

export async function moderatePost(
  postId: string,
  status: PostStatus,
  moderatedBy: string,
  reason?: string
): Promise<Post | null> {
  const result = await query<PostRow>(
    `UPDATE posts 
     SET status = $1, moderated_by = $2, moderated_at = NOW(), moderation_reason = $3, updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [status, moderatedBy, reason ?? null, postId]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const post = mapRowToPost(result.rows[0] as PostRow);
  
  // Log moderation action
  await query(
    `INSERT INTO moderation_logs (post_id, user_id, action, previous_status, new_status, reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [postId, moderatedBy, status, null, status, reason ?? null]
  );
  
  // Invalidate cache
  await deleteCachePattern(`posts:${post.wallId}:*`);
  
  return post;
}

export async function pinPost(postId: string, isPinned: boolean): Promise<Post | null> {
  const result = await query<PostRow>(
    `UPDATE posts SET is_pinned = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [isPinned, postId]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const post = mapRowToPost(result.rows[0] as PostRow);
  await deleteCachePattern(`posts:${post.wallId}:*`);
  
  return post;
}

export async function deletePost(postId: string): Promise<boolean> {
  // Get wall ID first for cache invalidation
  const postResult = await query<{ wall_id: string }>('SELECT wall_id FROM posts WHERE id = $1', [postId]);
  const wallId = postResult.rows[0]?.wall_id;
  
  const result = await query('DELETE FROM posts WHERE id = $1', [postId]);
  
  if (wallId) {
    await deleteCachePattern(`posts:${wallId}:*`);
  }
  
  return (result.rowCount ?? 0) > 0;
}

export async function getPostStats(wallId: string): Promise<{
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  byPlatform: Record<Platform, number>;
}> {
  const cacheKey = `post-stats:${wallId}`;
  const cached = await getCache<{
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    byPlatform: Record<Platform, number>;
  }>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  const result = await query<{
    total: string;
    pending: string;
    approved: string;
    rejected: string;
    twitter: string;
    instagram: string;
    youtube: string;
  }>(
    `SELECT 
      COUNT(*) as total,
      COUNT(*) FILTER (WHERE status = 'pending') as pending,
      COUNT(*) FILTER (WHERE status = 'approved') as approved,
      COUNT(*) FILTER (WHERE status = 'rejected') as rejected,
      COUNT(*) FILTER (WHERE platform = 'twitter') as twitter,
      COUNT(*) FILTER (WHERE platform = 'instagram') as instagram,
      COUNT(*) FILTER (WHERE platform = 'youtube') as youtube
     FROM posts WHERE wall_id = $1`,
    [wallId]
  );
  
  const row = result.rows[0];
  const stats = {
    total: parseInt(row?.total ?? '0', 10),
    pending: parseInt(row?.pending ?? '0', 10),
    approved: parseInt(row?.approved ?? '0', 10),
    rejected: parseInt(row?.rejected ?? '0', 10),
    byPlatform: {
      twitter: parseInt(row?.twitter ?? '0', 10),
      instagram: parseInt(row?.instagram ?? '0', 10),
      youtube: parseInt(row?.youtube ?? '0', 10),
    },
  };
  
  await setCache(cacheKey, stats, 60);
  
  return stats;
}
