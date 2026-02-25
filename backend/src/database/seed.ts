import bcrypt from 'bcryptjs';
import { pool } from './connection.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { v4 as uuidv4 } from 'uuid';

async function seed(): Promise<void> {
  logger.info('Starting database seeding...');
  
  try {
    // Create default organization
    const orgId = uuidv4();
    await pool.query(`
      INSERT INTO organizations (id, name, slug, plan, is_active)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (slug) DO NOTHING
    `, [orgId, 'Default Organization', 'default', 'free', true]);
    
    // Get the org ID (might already exist)
    const orgResult = await pool.query<{ id: string }>(
      'SELECT id FROM organizations WHERE slug = $1',
      ['default']
    );
    const finalOrgId = orgResult.rows[0]?.id ?? orgId;
    
    // Create admin user
    const passwordHash = await bcrypt.hash(config.admin.password, 12);
    await pool.query(`
      INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, role, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (email) DO UPDATE SET
        password_hash = EXCLUDED.password_hash,
        updated_at = NOW()
    `, [
      uuidv4(),
      finalOrgId,
      config.admin.email,
      passwordHash,
      'Admin',
      'User',
      'admin',
      true
    ]);
    
    // Create demo wall
    const wallId = uuidv4();
    await pool.query(`
      INSERT INTO walls (id, organization_id, name, slug, description, is_active, is_public, settings)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (organization_id, slug) DO NOTHING
    `, [
      wallId,
      finalOrgId,
      'Demo Social Wall',
      'demo',
      'A demo social wall showcasing hashtag aggregation',
      true,
      true,
      JSON.stringify({
        columns: 3,
        refreshInterval: 30,
        showAuthor: true,
        showTimestamp: true,
        autoApprove: false,
        theme: 'light',
        layout: 'grid'
      })
    ]);
    
    // Get the wall ID (might already exist)
    const wallResult = await pool.query<{ id: string }>(
      'SELECT id FROM walls WHERE slug = $1 AND organization_id = $2',
      ['demo', finalOrgId]
    );
    const finalWallId = wallResult.rows[0]?.id ?? wallId;
    
    // Add demo hashtags
    const demoHashtags = [
      { hashtag: '#technology', platform: 'all' },
      { hashtag: '#innovation', platform: 'twitter' },
      { hashtag: '#startup', platform: 'twitter' },
    ];
    
    for (const tag of demoHashtags) {
      await pool.query(`
        INSERT INTO wall_hashtags (id, wall_id, hashtag, platform, is_active)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (wall_id, hashtag, platform) DO NOTHING
      `, [uuidv4(), finalWallId, tag.hashtag, tag.platform, true]);
    }
    
    logger.info('Database seeding completed successfully');
    logger.info(`Admin user created: ${config.admin.email}`);
    logger.info('Demo wall created: /wall/demo');
  } catch (error) {
    logger.error('Seeding failed:', error);
    throw error;
  } finally {
    await pool.end();
  }
}

// Run if executed directly
seed()
  .then(() => {
    process.exit(0);
  })
  .catch(() => {
    process.exit(1);
  });
