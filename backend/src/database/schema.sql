-- ===========================================
-- RealTime Hashtag Wall - Database Schema
-- ===========================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- For text search

-- ===========================================
-- Organizations (Multi-tenant)
-- ===========================================
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    logo_url TEXT,
    settings JSONB DEFAULT '{}',
    plan VARCHAR(50) DEFAULT 'free',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_organizations_slug ON organizations(slug);
CREATE INDEX idx_organizations_is_active ON organizations(is_active);

-- ===========================================
-- Users
-- ===========================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    role VARCHAR(50) DEFAULT 'moderator',
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_organization_id ON users(organization_id);
CREATE INDEX idx_users_role ON users(role);

-- ===========================================
-- Walls (Social Wall configurations)
-- ===========================================
CREATE TABLE IF NOT EXISTS walls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    is_public BOOLEAN DEFAULT TRUE,
    settings JSONB DEFAULT '{
        "columns": 3,
        "refreshInterval": 30,
        "showAuthor": true,
        "showTimestamp": true,
        "autoApprove": false,
        "theme": "light",
        "layout": "grid"
    }',
    custom_css TEXT,
    embed_code TEXT,
    last_fetch_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, slug)
);

CREATE INDEX idx_walls_slug ON walls(slug);
CREATE INDEX idx_walls_organization_id ON walls(organization_id);
CREATE INDEX idx_walls_is_active ON walls(is_active);

-- ===========================================
-- Wall Hashtags
-- ===========================================
CREATE TABLE IF NOT EXISTS wall_hashtags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wall_id UUID REFERENCES walls(id) ON DELETE CASCADE,
    hashtag VARCHAR(255) NOT NULL,
    platform VARCHAR(50) NOT NULL, -- 'twitter', 'instagram', 'youtube', 'all'
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(wall_id, hashtag, platform)
);

CREATE INDEX idx_wall_hashtags_wall_id ON wall_hashtags(wall_id);
CREATE INDEX idx_wall_hashtags_hashtag ON wall_hashtags(hashtag);
CREATE INDEX idx_wall_hashtags_platform ON wall_hashtags(platform);

-- ===========================================
-- Posts (Aggregated social media posts)
-- ===========================================
CREATE TABLE IF NOT EXISTS posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wall_id UUID REFERENCES walls(id) ON DELETE CASCADE,
    
    -- Platform identification
    platform VARCHAR(50) NOT NULL, -- 'twitter', 'instagram', 'youtube'
    platform_post_id VARCHAR(255) NOT NULL,
    
    -- Author information
    author_id VARCHAR(255),
    author_username VARCHAR(255),
    author_display_name VARCHAR(255),
    author_avatar_url TEXT,
    author_verified BOOLEAN DEFAULT FALSE,
    
    -- Post content
    content TEXT,
    content_html TEXT, -- Rendered HTML with links/mentions
    media_type VARCHAR(50), -- 'image', 'video', 'gif', 'none'
    media_urls JSONB DEFAULT '[]',
    thumbnail_url TEXT,
    
    -- Engagement metrics
    likes_count INTEGER DEFAULT 0,
    comments_count INTEGER DEFAULT 0,
    shares_count INTEGER DEFAULT 0,
    views_count INTEGER DEFAULT 0,
    
    -- Post metadata
    hashtags JSONB DEFAULT '[]',
    mentions JSONB DEFAULT '[]',
    urls JSONB DEFAULT '[]',
    language VARCHAR(10),
    
    -- Original post info
    original_url TEXT,
    posted_at TIMESTAMP WITH TIME ZONE,
    
    -- Moderation
    status VARCHAR(50) DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'hidden'
    moderated_by UUID REFERENCES users(id),
    moderated_at TIMESTAMP WITH TIME ZONE,
    moderation_reason TEXT,
    
    -- Priority/Pinning
    is_pinned BOOLEAN DEFAULT FALSE,
    priority INTEGER DEFAULT 0,
    
    -- Timestamps
    fetched_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(wall_id, platform, platform_post_id)
);

CREATE INDEX idx_posts_wall_id ON posts(wall_id);
CREATE INDEX idx_posts_platform ON posts(platform);
CREATE INDEX idx_posts_status ON posts(status);
CREATE INDEX idx_posts_posted_at ON posts(posted_at DESC);
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_platform_post_id ON posts(platform_post_id);
CREATE INDEX idx_posts_wall_status ON posts(wall_id, status);
CREATE INDEX idx_posts_hashtags ON posts USING GIN(hashtags);

-- Full-text search index
CREATE INDEX idx_posts_content_search ON posts USING GIN(to_tsvector('english', COALESCE(content, '')));

-- ===========================================
-- Moderation Logs (Audit trail)
-- ===========================================
CREATE TABLE IF NOT EXISTS moderation_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL, -- 'approve', 'reject', 'hide', 'pin', 'unpin'
    previous_status VARCHAR(50),
    new_status VARCHAR(50),
    reason TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_moderation_logs_post_id ON moderation_logs(post_id);
CREATE INDEX idx_moderation_logs_user_id ON moderation_logs(user_id);
CREATE INDEX idx_moderation_logs_created_at ON moderation_logs(created_at DESC);

-- ===========================================
-- API Rate Limits (Track usage per org)
-- ===========================================
CREATE TABLE IF NOT EXISTS api_rate_limits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    requests_made INTEGER DEFAULT 0,
    requests_limit INTEGER DEFAULT 1000,
    window_start TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    window_end TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_api_rate_limits_org_platform ON api_rate_limits(organization_id, platform);

-- ===========================================
-- OAuth Tokens (Store platform tokens)
-- ===========================================
CREATE TABLE IF NOT EXISTS oauth_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    token_type VARCHAR(50),
    expires_at TIMESTAMP WITH TIME ZONE,
    scopes TEXT[],
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(organization_id, platform)
);

CREATE INDEX idx_oauth_tokens_org_platform ON oauth_tokens(organization_id, platform);

-- ===========================================
-- Refresh Tokens (JWT refresh tokens)
-- ===========================================
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_revoked BOOLEAN DEFAULT FALSE,
    user_agent TEXT,
    ip_address VARCHAR(45),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- ===========================================
-- Worker Jobs (Track background job status)
-- ===========================================
CREATE TABLE IF NOT EXISTS worker_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wall_id UUID REFERENCES walls(id) ON DELETE CASCADE,
    job_type VARCHAR(50) NOT NULL, -- 'fetch_posts', 'cleanup', 'analytics'
    status VARCHAR(50) DEFAULT 'pending', -- 'pending', 'running', 'completed', 'failed'
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_worker_jobs_wall_id ON worker_jobs(wall_id);
CREATE INDEX idx_worker_jobs_status ON worker_jobs(status);
CREATE INDEX idx_worker_jobs_created_at ON worker_jobs(created_at DESC);

-- ===========================================
-- Analytics (Daily aggregates)
-- ===========================================
CREATE TABLE IF NOT EXISTS analytics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wall_id UUID REFERENCES walls(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    posts_count INTEGER DEFAULT 0,
    approved_count INTEGER DEFAULT 0,
    rejected_count INTEGER DEFAULT 0,
    views_count INTEGER DEFAULT 0,
    platform_breakdown JSONB DEFAULT '{}',
    hashtag_breakdown JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(wall_id, date)
);

CREATE INDEX idx_analytics_wall_id ON analytics(wall_id);
CREATE INDEX idx_analytics_date ON analytics(date DESC);

-- ===========================================
-- Functions
-- ===========================================

-- Update timestamp trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply triggers
CREATE TRIGGER update_organizations_updated_at
    BEFORE UPDATE ON organizations
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_walls_updated_at
    BEFORE UPDATE ON walls
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_posts_updated_at
    BEFORE UPDATE ON posts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_analytics_updated_at
    BEFORE UPDATE ON analytics
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ===========================================
-- Views
-- ===========================================

-- Wall statistics view
CREATE OR REPLACE VIEW wall_statistics AS
SELECT 
    w.id AS wall_id,
    w.name,
    w.slug,
    w.organization_id,
    COUNT(p.id) AS total_posts,
    COUNT(CASE WHEN p.status = 'approved' THEN 1 END) AS approved_posts,
    COUNT(CASE WHEN p.status = 'pending' THEN 1 END) AS pending_posts,
    COUNT(CASE WHEN p.status = 'rejected' THEN 1 END) AS rejected_posts,
    COUNT(DISTINCT p.platform) AS platforms_count,
    MAX(p.fetched_at) AS last_fetch_at
FROM walls w
LEFT JOIN posts p ON w.id = p.wall_id
GROUP BY w.id, w.name, w.slug, w.organization_id;

-- User activity view
CREATE OR REPLACE VIEW user_activity AS
SELECT 
    u.id AS user_id,
    u.email,
    u.organization_id,
    COUNT(ml.id) AS moderation_actions,
    COUNT(CASE WHEN ml.action = 'approve' THEN 1 END) AS approvals,
    COUNT(CASE WHEN ml.action = 'reject' THEN 1 END) AS rejections,
    MAX(ml.created_at) AS last_action_at
FROM users u
LEFT JOIN moderation_logs ml ON u.id = ml.user_id
GROUP BY u.id, u.email, u.organization_id;
