import { query } from '../database/connection.js';
import { Wall, WallSettings, WallHashtag, Platform } from '../types/index.js';
import { getCache, setCache, deleteCache, deleteCachePattern } from '../utils/redis.js';
import { v4 as uuidv4 } from 'uuid';

interface WallRow {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  is_public: boolean;
  settings: WallSettings;
  custom_css: string | null;
  embed_code: string | null;
  last_fetch_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface WallHashtagRow {
  id: string;
  wall_id: string;
  hashtag: string;
  platform: string;
  is_active: boolean;
  created_at: Date;
}

function mapRowToWall(row: WallRow): Wall {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? undefined,
    isActive: row.is_active,
    isPublic: row.is_public,
    settings: row.settings,
    customCss: row.custom_css ?? undefined,
    embedCode: row.embed_code ?? undefined,
    lastFetchAt: row.last_fetch_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToHashtag(row: WallHashtagRow): WallHashtag {
  return {
    id: row.id,
    wallId: row.wall_id,
    hashtag: row.hashtag,
    platform: row.platform as Platform | 'all',
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function getWallById(id: string): Promise<Wall | null> {
  const cacheKey = `wall:id:${id}`;
  const cached = await getCache<Wall>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  const result = await query<WallRow>(
    'SELECT * FROM walls WHERE id = $1',
    [id]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const wall = mapRowToWall(result.rows[0] as WallRow);
  await setCache(cacheKey, wall, 300);
  
  return wall;
}

export async function getWallBySlug(slug: string, organizationId?: string): Promise<Wall | null> {
  const cacheKey = `wall:slug:${slug}:${organizationId ?? 'any'}`;
  const cached = await getCache<Wall>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  let queryText = 'SELECT * FROM walls WHERE slug = $1';
  const params: unknown[] = [slug];
  
  if (organizationId) {
    queryText += ' AND organization_id = $2';
    params.push(organizationId);
  }
  
  const result = await query<WallRow>(queryText, params);
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const wall = mapRowToWall(result.rows[0] as WallRow);
  await setCache(cacheKey, wall, 300);
  
  return wall;
}

export async function getWallsByOrganization(organizationId: string): Promise<Wall[]> {
  const cacheKey = `walls:org:${organizationId}`;
  const cached = await getCache<Wall[]>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  const result = await query<WallRow>(
    'SELECT * FROM walls WHERE organization_id = $1 ORDER BY created_at DESC',
    [organizationId]
  );
  
  const walls = result.rows.map(row => mapRowToWall(row));
  await setCache(cacheKey, walls, 300);
  
  return walls;
}

export interface CreateWallData {
  organizationId: string;
  name: string;
  slug: string;
  description?: string;
  settings?: Partial<WallSettings>;
}

export async function createWall(data: CreateWallData): Promise<Wall> {
  const defaultSettings: WallSettings = {
    columns: 3,
    refreshInterval: 30,
    showAuthor: true,
    showTimestamp: true,
    autoApprove: false,
    theme: 'light',
    layout: 'grid',
  };
  
  const settings = { ...defaultSettings, ...data.settings };
  
  const result = await query<WallRow>(
    `INSERT INTO walls (id, organization_id, name, slug, description, settings)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [uuidv4(), data.organizationId, data.name, data.slug, data.description ?? null, JSON.stringify(settings)]
  );
  
  // Invalidate cache
  await deleteCachePattern(`walls:org:${data.organizationId}`);
  
  return mapRowToWall(result.rows[0] as WallRow);
}

export interface UpdateWallData {
  name?: string;
  description?: string;
  isActive?: boolean;
  isPublic?: boolean;
  settings?: Partial<WallSettings>;
  customCss?: string;
}

export async function updateWall(id: string, data: UpdateWallData): Promise<Wall | null> {
  // Get current wall to merge settings
  const currentWall = await getWallById(id);
  if (!currentWall) {
    return null;
  }
  
  const updates: string[] = [];
  const params: unknown[] = [];
  let paramIndex = 1;
  
  if (data.name !== undefined) {
    updates.push(`name = $${paramIndex}`);
    params.push(data.name);
    paramIndex++;
  }
  
  if (data.description !== undefined) {
    updates.push(`description = $${paramIndex}`);
    params.push(data.description);
    paramIndex++;
  }
  
  if (data.isActive !== undefined) {
    updates.push(`is_active = $${paramIndex}`);
    params.push(data.isActive);
    paramIndex++;
  }
  
  if (data.isPublic !== undefined) {
    updates.push(`is_public = $${paramIndex}`);
    params.push(data.isPublic);
    paramIndex++;
  }
  
  if (data.settings !== undefined) {
    const mergedSettings = { ...currentWall.settings, ...data.settings };
    updates.push(`settings = $${paramIndex}`);
    params.push(JSON.stringify(mergedSettings));
    paramIndex++;
  }
  
  if (data.customCss !== undefined) {
    updates.push(`custom_css = $${paramIndex}`);
    params.push(data.customCss);
    paramIndex++;
  }
  
  if (updates.length === 0) {
    return currentWall;
  }
  
  params.push(id);
  
  const result = await query<WallRow>(
    `UPDATE walls SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramIndex} RETURNING *`,
    params
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const wall = mapRowToWall(result.rows[0] as WallRow);
  
  // Invalidate caches
  await deleteCache(`wall:id:${id}`);
  await deleteCachePattern(`wall:slug:${wall.slug}:*`);
  await deleteCachePattern(`walls:org:${wall.organizationId}`);
  
  return wall;
}

export async function deleteWall(id: string): Promise<boolean> {
  const wall = await getWallById(id);
  if (!wall) {
    return false;
  }
  
  const result = await query('DELETE FROM walls WHERE id = $1', [id]);
  
  // Invalidate caches
  await deleteCache(`wall:id:${id}`);
  await deleteCachePattern(`wall:slug:${wall.slug}:*`);
  await deleteCachePattern(`walls:org:${wall.organizationId}`);
  
  return (result.rowCount ?? 0) > 0;
}

export async function getWallHashtags(wallId: string): Promise<WallHashtag[]> {
  const cacheKey = `wall-hashtags:${wallId}`;
  const cached = await getCache<WallHashtag[]>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  const result = await query<WallHashtagRow>(
    'SELECT * FROM wall_hashtags WHERE wall_id = $1 AND is_active = true ORDER BY created_at',
    [wallId]
  );
  
  const hashtags = result.rows.map(row => mapRowToHashtag(row));
  await setCache(cacheKey, hashtags, 300);
  
  return hashtags;
}

export async function addWallHashtag(
  wallId: string,
  hashtag: string,
  platform: Platform | 'all' = 'all'
): Promise<WallHashtag> {
  // Normalize hashtag
  const normalizedHashtag = hashtag.startsWith('#') ? hashtag : `#${hashtag}`;
  
  const result = await query<WallHashtagRow>(
    `INSERT INTO wall_hashtags (id, wall_id, hashtag, platform)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (wall_id, hashtag, platform) DO UPDATE SET is_active = true
     RETURNING *`,
    [uuidv4(), wallId, normalizedHashtag.toLowerCase(), platform]
  );
  
  await deleteCache(`wall-hashtags:${wallId}`);
  
  return mapRowToHashtag(result.rows[0] as WallHashtagRow);
}

export async function removeWallHashtag(wallId: string, hashtagId: string): Promise<boolean> {
  const result = await query(
    'DELETE FROM wall_hashtags WHERE id = $1 AND wall_id = $2',
    [hashtagId, wallId]
  );
  
  await deleteCache(`wall-hashtags:${wallId}`);
  
  return (result.rowCount ?? 0) > 0;
}

export async function updateLastFetch(wallId: string): Promise<void> {
  await query(
    'UPDATE walls SET last_fetch_at = NOW() WHERE id = $1',
    [wallId]
  );
  
  await deleteCache(`wall:id:${wallId}`);
}

export async function getActiveWallsForFetching(): Promise<Wall[]> {
  const result = await query<WallRow>(
    `SELECT w.* FROM walls w
     JOIN organizations o ON w.organization_id = o.id
     WHERE w.is_active = true AND o.is_active = true
     ORDER BY w.last_fetch_at NULLS FIRST`
  );
  
  return result.rows.map(row => mapRowToWall(row));
}
