# RealTime Hashtag Wall

A production-ready SaaS platform that aggregates public social media posts using hashtags from Twitter/X, Instagram, and YouTube into customizable live social walls.

## Features

- 🔄 **Multi-Platform Aggregation**: Twitter/X, Instagram, YouTube
- ⏱️ **Automatic Updates**: Every 15 minutes via background workers
- 🛡️ **Moderation Dashboard**: Approve/reject posts before display
- 📊 **Live Social Wall**: Real-time grid layout display
- 🏷️ **Hashtag Filtering**: Filter posts by specific hashtags
- 🏢 **Multi-Tenant**: Support for multiple walls/organizations
- 🔐 **JWT Authentication**: Secure admin access
- 🐳 **Docker Ready**: Full containerized deployment

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Load Balancer (ALB)                       │
└─────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┼───────────────┐
                    │               │               │
              ┌─────▼─────┐   ┌─────▼─────┐   ┌─────▼─────┐
              │  Frontend │   │  Backend  │   │  Backend  │
              │  (React)  │   │  (API)    │   │  (API)    │
              └───────────┘   └─────┬─────┘   └─────┬─────┘
                                    │               │
                    ┌───────────────┴───────────────┘
                    │
              ┌─────▼─────┐
              │   Redis   │ ◄── Cache + Job Queue
              └─────┬─────┘
                    │
              ┌─────▼─────┐
              │ PostgreSQL│ ◄── Primary Database
              └───────────┘
                    │
              ┌─────▼─────┐
              │  Workers  │ ◄── Background Jobs (BullMQ)
              └───────────┘
```

## Tech Stack

- **Backend**: Node.js (Express) + TypeScript
- **Frontend**: React (Vite) + TypeScript
- **Database**: PostgreSQL
- **Cache/Queue**: Redis + BullMQ
- **Authentication**: JWT
- **Containerization**: Docker + Docker Compose

## Quick Start

### Prerequisites

- Node.js 20+
- Docker & Docker Compose
- PostgreSQL 15+
- Redis 7+

### Development Setup

1. **Clone and install dependencies**
   ```bash
   cd everwall
   
   # Backend
   cd backend
   npm install
   cp .env.example .env
   
   # Frontend
   cd ../frontend
   npm install
   cp .env.example .env
   ```

2. **Start infrastructure with Docker**
   ```bash
   docker-compose up -d postgres redis
   ```

3. **Run database migrations**
   ```bash
   cd backend
   npm run db:migrate
   npm run db:seed
   ```

4. **Start development servers**
   ```bash
   # Terminal 1 - Backend
   cd backend && npm run dev
   
   # Terminal 2 - Worker
   cd backend && npm run worker
   
   # Terminal 3 - Frontend
   cd frontend && npm run dev
   ```

5. **Access the application**
   - Frontend: http://localhost:5173
   - Backend API: http://localhost:3000
   - API Docs: http://localhost:3000/api-docs

### Production Setup (Docker)

```bash
docker-compose -f docker-compose.prod.yml up -d
```

## API Documentation

### Authentication

```bash
# Login
POST /api/auth/login
{
  "email": "admin@example.com",
  "password": "your-password"
}

# Response
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": 1, "email": "admin@example.com" }
}
```

### Walls

```bash
# Create Wall
POST /api/walls
Authorization: Bearer <token>
{
  "name": "My Event Wall",
  "slug": "my-event",
  "hashtags": ["#myevent", "#conference2026"]
}

# Get Wall Posts (Public)
GET /api/walls/:slug/posts?status=approved&hashtag=#myevent
```

## Social Media API Configuration

### Twitter/X API

1. Create a developer account at https://developer.twitter.com
2. Create a project and app
3. Get Bearer Token for API v2
4. Add to `.env`:
   ```
   TWITTER_BEARER_TOKEN=your-bearer-token
   ```

### Instagram Basic Display API

⚠️ **Note**: Instagram's public API is very limited. Options:
1. **Instagram Basic Display API**: Only for authenticated users
2. **Instagram Graph API**: Requires Facebook Business account
3. **Web Scraping**: Not recommended (ToS violation)

For production, use the Graph API with a Facebook Business account.

### YouTube Data API

1. Go to Google Cloud Console
2. Enable YouTube Data API v3
3. Create API key
4. Add to `.env`:
   ```
   YOUTUBE_API_KEY=your-api-key
   ```

## Rate Limiting Strategy

### Twitter/X
- **Limit**: 450 requests/15 min (App-only auth)
- **Strategy**: 
  - Cache results in Redis for 5 minutes
  - Use pagination cursors
  - Implement exponential backoff
  - Queue requests to spread load

### Instagram
- **Limit**: 200 requests/hour (Graph API)
- **Strategy**:
  - Aggressive caching (15 min TTL)
  - Batch requests where possible
  - Respect rate limit headers

### YouTube
- **Limit**: 10,000 units/day
- **Strategy**:
  - Search costs 100 units, use sparingly
  - Cache results for 30 minutes
  - Use video IDs for cheaper calls

### Implementation

```typescript
// Rate limiter with Redis
const rateLimiter = new RateLimiter({
  redis: redisClient,
  maxRequests: 450,
  windowMs: 15 * 60 * 1000,
  keyPrefix: 'twitter'
});

// Before API call
if (await rateLimiter.canProceed()) {
  await fetchTwitterPosts(hashtag);
} else {
  const retryAfter = await rateLimiter.getRetryAfter();
  throw new RateLimitError(retryAfter);
}
```

## OAuth Implementation

### Twitter OAuth 2.0 (for user actions)

```typescript
// OAuth 2.0 PKCE Flow
const authUrl = `https://twitter.com/i/oauth2/authorize?` +
  `response_type=code&` +
  `client_id=${CLIENT_ID}&` +
  `redirect_uri=${REDIRECT_URI}&` +
  `scope=tweet.read%20users.read&` +
  `state=${state}&` +
  `code_challenge=${codeChallenge}&` +
  `code_challenge_method=S256`;
```

### Instagram OAuth (Graph API)

```typescript
// Facebook Login Flow
const authUrl = `https://www.facebook.com/v18.0/dialog/oauth?` +
  `client_id=${FB_APP_ID}&` +
  `redirect_uri=${REDIRECT_URI}&` +
  `scope=instagram_basic,instagram_content_publish&` +
  `state=${state}`;
```

## Database Schema

See `backend/src/database/schema.sql` for complete schema.

### Core Tables

- **organizations**: Multi-tenant organizations
- **users**: Admin users with roles
- **walls**: Social walls configuration
- **wall_hashtags**: Hashtags per wall
- **posts**: Aggregated social media posts
- **moderation_logs**: Audit trail for moderation

## Deployment on AWS (Low Cost)

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Route 53 (DNS)                         │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│                  CloudFront (CDN) - $0-5/mo                 │
└─────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────┐
│              Application Load Balancer - $16/mo             │
└─────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              │                               │
    ┌─────────▼─────────┐         ┌──────────▼──────────┐
    │   ECS Fargate     │         │    ECS Fargate      │
    │   (API + Worker)  │         │    (Frontend SSR)   │
    │   t3.micro equiv  │         │    Optional         │
    │   ~$15/mo         │         │                     │
    └─────────┬─────────┘         └─────────────────────┘
              │
    ┌─────────▼─────────┐
    │   RDS PostgreSQL  │
    │   db.t3.micro     │
    │   ~$13/mo         │
    └─────────┬─────────┘
              │
    ┌─────────▼─────────┐
    │  ElastiCache Redis│
    │  cache.t3.micro   │
    │  ~$12/mo          │
    └───────────────────┘
```

### Estimated Monthly Cost: ~$56-75/mo

| Service | Tier | Cost/mo |
|---------|------|---------|
| ECS Fargate | 0.25 vCPU, 0.5GB | ~$15 |
| RDS PostgreSQL | db.t3.micro | ~$13 |
| ElastiCache Redis | cache.t3.micro | ~$12 |
| ALB | Basic | ~$16 |
| CloudFront | 100GB transfer | ~$0-5 |
| S3 (assets) | 10GB | ~$1 |
| **Total** | | **~$57-62** |

### Cost Optimization Tips

1. **Use Spot Instances**: Save 70% on ECS Fargate Spot
2. **Reserved Instances**: Save 30-40% with 1-year commitment
3. **Auto-scaling**: Scale down during off-peak hours
4. **S3 + CloudFront**: Serve static frontend from S3

### Deployment Steps

1. **Infrastructure Setup (Terraform)**
   ```bash
   cd infrastructure/terraform
   terraform init
   terraform plan
   terraform apply
   ```

2. **CI/CD with GitHub Actions**
   - Push to `main` triggers deployment
   - Docker images pushed to ECR
   - ECS service updated automatically

## Environment Variables

See `.env.example` files in both `backend/` and `frontend/` directories.

## Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## License

MIT License - see LICENSE file for details.
