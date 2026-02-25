import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../database/connection.js';
import { config } from '../config/index.js';
import { User, UserWithoutPassword, JWTPayload } from '../types/index.js';
import { v4 as uuidv4 } from 'uuid';
import { getCache, setCache, deleteCache } from '../utils/redis.js';

interface UserRow {
  id: string;
  organization_id: string;
  email: string;
  password_hash: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
  avatar_url: string | null;
  is_active: boolean;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapRowToUser(row: UserRow): User {
  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    passwordHash: row.password_hash,
    firstName: row.first_name ?? undefined,
    lastName: row.last_name ?? undefined,
    role: row.role as User['role'],
    avatarUrl: row.avatar_url ?? undefined,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeUser(user: User): UserWithoutPassword {
  const { passwordHash: _, ...userWithoutPassword } = user;
  return userWithoutPassword;
}

export async function login(
  email: string,
  password: string
): Promise<{ user: UserWithoutPassword; accessToken: string; refreshToken: string } | null> {
  const result = await query<UserRow>(
    'SELECT * FROM users WHERE email = $1 AND is_active = true',
    [email.toLowerCase()]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const user = mapRowToUser(result.rows[0] as UserRow);
  
  const isValidPassword = await bcrypt.compare(password, user.passwordHash);
  if (!isValidPassword) {
    return null;
  }
  
  // Update last login
  await query(
    'UPDATE users SET last_login_at = NOW() WHERE id = $1',
    [user.id]
  );
  
  // Generate tokens
  const payload: JWTPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
  };
  
  const accessToken = jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
  
  const refreshToken = jwt.sign({ userId: user.id }, config.jwt.secret, {
    expiresIn: config.jwt.refreshExpiresIn,
  });
  
  // Store refresh token hash in database
  const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 days')`,
    [uuidv4(), user.id, refreshTokenHash]
  );
  
  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshAccessToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  try {
    const decoded = jwt.verify(refreshToken, config.jwt.secret) as { userId: string };
    
    // Get user
    const userResult = await query<UserRow>(
      'SELECT * FROM users WHERE id = $1 AND is_active = true',
      [decoded.userId]
    );
    
    if (userResult.rows.length === 0) {
      return null;
    }
    
    const user = mapRowToUser(userResult.rows[0] as UserRow);
    
    // Verify refresh token exists and is not revoked
    const tokenResult = await query<{ id: string; token_hash: string }>(
      'SELECT id, token_hash FROM refresh_tokens WHERE user_id = $1 AND is_revoked = false AND expires_at > NOW()',
      [user.id]
    );
    
    let validToken = false;
    for (const row of tokenResult.rows) {
      if (await bcrypt.compare(refreshToken, row.token_hash)) {
        validToken = true;
        // Revoke old token
        await query('UPDATE refresh_tokens SET is_revoked = true WHERE id = $1', [row.id]);
        break;
      }
    }
    
    if (!validToken) {
      return null;
    }
    
    // Generate new tokens
    const payload: JWTPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    };
    
    const newAccessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
    });
    
    const newRefreshToken = jwt.sign({ userId: user.id }, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
    });
    
    // Store new refresh token
    const newRefreshTokenHash = await bcrypt.hash(newRefreshToken, 10);
    await query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '30 days')`,
      [uuidv4(), user.id, newRefreshTokenHash]
    );
    
    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  } catch {
    return null;
  }
}

export async function logout(userId: string): Promise<void> {
  // Revoke all refresh tokens for user
  await query(
    'UPDATE refresh_tokens SET is_revoked = true WHERE user_id = $1',
    [userId]
  );
  
  await deleteCache(`user:${userId}`);
}

export async function getUserById(id: string): Promise<UserWithoutPassword | null> {
  const cacheKey = `user:${id}`;
  const cached = await getCache<UserWithoutPassword>(cacheKey);
  
  if (cached) {
    return cached;
  }
  
  const result = await query<UserRow>(
    'SELECT * FROM users WHERE id = $1',
    [id]
  );
  
  if (result.rows.length === 0) {
    return null;
  }
  
  const user = sanitizeUser(mapRowToUser(result.rows[0] as UserRow));
  await setCache(cacheKey, user, 300);
  
  return user;
}

export async function getUsersByOrganization(organizationId: string): Promise<UserWithoutPassword[]> {
  const result = await query<UserRow>(
    'SELECT * FROM users WHERE organization_id = $1 ORDER BY created_at DESC',
    [organizationId]
  );
  
  return result.rows.map(row => sanitizeUser(mapRowToUser(row)));
}

export interface CreateUserData {
  organizationId: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  role?: 'admin' | 'moderator' | 'viewer';
}

export async function createUser(data: CreateUserData): Promise<UserWithoutPassword> {
  const passwordHash = await bcrypt.hash(data.password, 12);
  
  const result = await query<UserRow>(
    `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, role)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      uuidv4(),
      data.organizationId,
      data.email.toLowerCase(),
      passwordHash,
      data.firstName ?? null,
      data.lastName ?? null,
      data.role ?? 'moderator',
    ]
  );
  
  return sanitizeUser(mapRowToUser(result.rows[0] as UserRow));
}

export async function updateUserPassword(userId: string, newPassword: string): Promise<boolean> {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  
  const result = await query(
    'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
    [passwordHash, userId]
  );
  
  // Revoke all refresh tokens
  await query(
    'UPDATE refresh_tokens SET is_revoked = true WHERE user_id = $1',
    [userId]
  );
  
  await deleteCache(`user:${userId}`);
  
  return (result.rowCount ?? 0) > 0;
}

export async function deactivateUser(userId: string): Promise<boolean> {
  const result = await query(
    'UPDATE users SET is_active = false, updated_at = NOW() WHERE id = $1',
    [userId]
  );
  
  // Revoke all refresh tokens
  await query(
    'UPDATE refresh_tokens SET is_revoked = true WHERE user_id = $1',
    [userId]
  );
  
  await deleteCache(`user:${userId}`);
  
  return (result.rowCount ?? 0) > 0;
}
