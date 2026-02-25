-- Initialize database for Docker setup
-- This file is automatically run when PostgreSQL container starts

-- The schema.sql will be run via migrations, this is just for initial setup
-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Grant privileges
GRANT ALL PRIVILEGES ON DATABASE hashtagwall TO hashtagwall;
