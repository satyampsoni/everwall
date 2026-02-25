import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { createFetchWorker, scheduleAllWallFetches, fetchQueue } from './queues/fetchQueue.js';
import { redis } from './utils/redis.js';
import { closePool } from './database/connection.js';

logger.info('Starting worker process...');

// Create the worker
const worker = createFetchWorker();

logger.info('Fetch worker started');

// Schedule initial fetch for all walls
async function initialFetch(): Promise<void> {
  logger.info('Running initial fetch for all walls...');
  await scheduleAllWallFetches();
}

// Schedule recurring fetches using a simple interval
// In production, you might want to use a proper cron library
function setupScheduler(): void {
  const intervalMs = config.worker.fetchIntervalMinutes * 60 * 1000;
  
  logger.info(`Setting up scheduler to run every ${config.worker.fetchIntervalMinutes} minutes`);
  
  // Run initial fetch after 10 seconds (let services initialize)
  setTimeout(async () => {
    await initialFetch();
  }, 10000);
  
  // Then run every interval
  setInterval(async () => {
    logger.info('Running scheduled fetch for all walls...');
    await scheduleAllWallFetches();
  }, intervalMs);
}

// Graceful shutdown
async function shutdown(): Promise<void> {
  logger.info('Shutting down worker...');
  
  await worker.close();
  await fetchQueue.close();
  await closePool();
  await redis.quit();
  
  logger.info('Worker shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception:', error);
  shutdown();
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection at:', promise, 'reason:', reason);
});

// Start the scheduler
setupScheduler();

logger.info('Worker is running. Press Ctrl+C to exit.');
