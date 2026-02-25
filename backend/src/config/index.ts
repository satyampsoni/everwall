import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

interface Config {
  env: string;
  port: number;
  apiVersion: string;
  
  db: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
    ssl: boolean;
    pool: {
      min: number;
      max: number;
    };
  };
  
  redis: {
    host: string;
    port: number;
    password: string;
    db: number;
  };
  
  jwt: {
    secret: string;
    expiresIn: string;
    refreshExpiresIn: string;
  };
  
  cors: {
    frontendUrl: string;
    allowedOrigins: string[];
  };
  
  social: {
    twitter: {
      bearerToken: string;
      apiKey: string;
      apiSecret: string;
      accessToken: string;
      accessSecret: string;
    };
    youtube: {
      apiKey: string;
    };
    instagram: {
      appId: string;
      appSecret: string;
      accessToken: string;
    };
  };
  
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  
  logging: {
    level: string;
    format: string;
  };
  
  worker: {
    fetchIntervalMinutes: number;
    maxPostsPerFetch: number;
    postCacheTtlSeconds: number;
  };
  
  features: {
    enableTwitter: boolean;
    enableYoutube: boolean;
    enableInstagram: boolean;
  };
  
  encryption: {
    key: string;
  };
  
  admin: {
    email: string;
    password: string;
  };
}

const requiredEnvVars = ['JWT_SECRET'];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar] && process.env['NODE_ENV'] === 'production') {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

export const config: Config = {
  env: process.env['NODE_ENV'] ?? 'development',
  port: parseInt(process.env['PORT'] ?? '3000', 10),
  apiVersion: process.env['API_VERSION'] ?? 'v1',
  
  db: {
    host: process.env['DB_HOST'] ?? 'localhost',
    port: parseInt(process.env['DB_PORT'] ?? '5432', 10),
    user: process.env['DB_USER'] ?? 'hashtagwall',
    password: process.env['DB_PASSWORD'] ?? 'hashtagwall123',
    database: process.env['DB_NAME'] ?? 'hashtagwall',
    ssl: process.env['DB_SSL'] === 'true',
    pool: {
      min: parseInt(process.env['DB_POOL_MIN'] ?? '2', 10),
      max: parseInt(process.env['DB_POOL_MAX'] ?? '10', 10),
    },
  },
  
  redis: {
    host: process.env['REDIS_HOST'] ?? 'localhost',
    port: parseInt(process.env['REDIS_PORT'] ?? '6379', 10),
    password: process.env['REDIS_PASSWORD'] ?? '',
    db: parseInt(process.env['REDIS_DB'] ?? '0', 10),
  },
  
  jwt: {
    secret: process.env['JWT_SECRET'] ?? 'dev-secret-key-change-in-production',
    expiresIn: process.env['JWT_EXPIRES_IN'] ?? '7d',
    refreshExpiresIn: process.env['JWT_REFRESH_EXPIRES_IN'] ?? '30d',
  },
  
  cors: {
    frontendUrl: process.env['FRONTEND_URL'] ?? 'http://localhost:5173',
    allowedOrigins: (process.env['ALLOWED_ORIGINS'] ?? 'http://localhost:5173').split(','),
  },
  
  social: {
    twitter: {
      bearerToken: process.env['TWITTER_BEARER_TOKEN'] ?? '',
      apiKey: process.env['TWITTER_API_KEY'] ?? '',
      apiSecret: process.env['TWITTER_API_SECRET'] ?? '',
      accessToken: process.env['TWITTER_ACCESS_TOKEN'] ?? '',
      accessSecret: process.env['TWITTER_ACCESS_SECRET'] ?? '',
    },
    youtube: {
      apiKey: process.env['YOUTUBE_API_KEY'] ?? '',
    },
    instagram: {
      appId: process.env['INSTAGRAM_APP_ID'] ?? '',
      appSecret: process.env['INSTAGRAM_APP_SECRET'] ?? '',
      accessToken: process.env['INSTAGRAM_ACCESS_TOKEN'] ?? '',
    },
  },
  
  rateLimit: {
    windowMs: parseInt(process.env['RATE_LIMIT_WINDOW_MS'] ?? '900000', 10),
    maxRequests: parseInt(process.env['RATE_LIMIT_MAX_REQUESTS'] ?? '100', 10),
  },
  
  logging: {
    level: process.env['LOG_LEVEL'] ?? 'debug',
    format: process.env['LOG_FORMAT'] ?? 'dev',
  },
  
  worker: {
    fetchIntervalMinutes: parseInt(process.env['FETCH_INTERVAL_MINUTES'] ?? '15', 10),
    maxPostsPerFetch: parseInt(process.env['MAX_POSTS_PER_FETCH'] ?? '100', 10),
    postCacheTtlSeconds: parseInt(process.env['POST_CACHE_TTL_SECONDS'] ?? '300', 10),
  },
  
  features: {
    enableTwitter: process.env['ENABLE_TWITTER'] !== 'false',
    enableYoutube: process.env['ENABLE_YOUTUBE'] !== 'false',
    enableInstagram: process.env['ENABLE_INSTAGRAM'] === 'true',
  },
  
  encryption: {
    key: process.env['ENCRYPTION_KEY'] ?? 'default-32-char-encryption-key!!',
  },
  
  admin: {
    email: process.env['ADMIN_EMAIL'] ?? 'admin@hashtagwall.com',
    password: process.env['ADMIN_PASSWORD'] ?? 'ChangeThisPassword123!',
  },
};

export default config;
