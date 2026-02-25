import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server } from 'socket.io';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter.js';
import { ExpressAdapter } from '@bull-board/express';

import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { healthCheck as dbHealthCheck, closePool } from './database/connection.js';
import { healthCheck as redisHealthCheck, redis } from './utils/redis.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

// Routes
import authRoutes from './routes/auth.js';
import wallRoutes from './routes/walls.js';
import postRoutes from './routes/posts.js';

// Queues
import { fetchQueue } from './queues/fetchQueue.js';

const app = express();
const httpServer = createServer(app);

// Socket.io for real-time updates
const io = new Server(httpServer, {
  cors: {
    origin: config.cors.allowedOrigins,
    methods: ['GET', 'POST'],
  },
});

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable for API
}));
app.use(cors({
  origin: config.cors.allowedOrigins,
  credentials: true,
}));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(config.logging.format, {
  stream: {
    write: (message: string) => logger.info(message.trim()),
  },
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later',
    },
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', limiter);

// Swagger documentation
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'RealTime Hashtag Wall API',
      version: '1.0.0',
      description: 'API for aggregating and displaying social media posts by hashtags',
    },
    servers: [
      {
        url: `http://localhost:${config.port}`,
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  apis: ['./src/routes/*.ts'],
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Bull Board (queue monitoring)
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
  queues: [new BullMQAdapter(fetchQueue)],
  serverAdapter,
});

app.use('/admin/queues', serverAdapter.getRouter());

// Health check endpoint
app.get('/health', async (_req, res) => {
  const dbHealthy = await dbHealthCheck();
  const redisHealthy = await redisHealthCheck();
  
  const status = dbHealthy && redisHealthy ? 'healthy' : 'unhealthy';
  const statusCode = status === 'healthy' ? 200 : 503;
  
  res.status(statusCode).json({
    status,
    timestamp: new Date().toISOString(),
    services: {
      database: dbHealthy ? 'up' : 'down',
      redis: redisHealthy ? 'up' : 'down',
    },
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/walls', wallRoutes);
app.use('/api/posts', postRoutes);

// Socket.io connection handling
io.on('connection', (socket) => {
  logger.debug('Client connected:', socket.id);
  
  // Join wall room for real-time updates
  socket.on('join-wall', (wallSlug: string) => {
    socket.join(`wall:${wallSlug}`);
    logger.debug(`Client ${socket.id} joined wall:${wallSlug}`);
  });
  
  socket.on('leave-wall', (wallSlug: string) => {
    socket.leave(`wall:${wallSlug}`);
    logger.debug(`Client ${socket.id} left wall:${wallSlug}`);
  });
  
  socket.on('disconnect', () => {
    logger.debug('Client disconnected:', socket.id);
  });
});

// Export io for use in other modules
export { io };

// Emit new posts to wall rooms
export function emitNewPosts(wallSlug: string, posts: unknown[]): void {
  io.to(`wall:${wallSlug}`).emit('new-posts', posts);
}

export function emitPostModerated(wallSlug: string, post: unknown): void {
  io.to(`wall:${wallSlug}`).emit('post-moderated', post);
}

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Graceful shutdown
async function shutdown(): Promise<void> {
  logger.info('Shutting down gracefully...');
  
  httpServer.close();
  await closePool();
  await redis.quit();
  await fetchQueue.close();
  
  logger.info('Shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Start server
const PORT = config.port;

httpServer.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
  logger.info(`Environment: ${config.env}`);
  logger.info(`API Docs: http://localhost:${PORT}/api-docs`);
  logger.info(`Queue Dashboard: http://localhost:${PORT}/admin/queues`);
});

export default app;
