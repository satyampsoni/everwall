import { Queue, Worker, Job } from 'bullmq';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { redis } from '../utils/redis.js';
import { FetchJobData, FetchResult, Platform } from '../types/index.js';
import { fetchPostsFromPlatform } from '../services/socialMediaService.js';
import { createPostsBatch } from '../services/postService.js';
import { getWallHashtags, updateLastFetch, getWallById } from '../services/wallService.js';

const QUEUE_NAME = 'fetch-posts';

// Queue for scheduling post fetch jobs
export const fetchQueue = new Queue<FetchJobData>(QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: 100,
    removeOnFail: 50,
  },
});

// Process fetch jobs
export async function processFetchJob(job: Job<FetchJobData>): Promise<FetchResult[]> {
  const { wallId, hashtags, platforms } = job.data;
  const results: FetchResult[] = [];
  
  logger.info(`Processing fetch job for wall ${wallId}`, { hashtags, platforms });
  
  for (const hashtag of hashtags) {
    for (const platform of platforms) {
      try {
        const posts = await fetchPostsFromPlatform(platform, hashtag, wallId, config.worker.maxPostsPerFetch);
        
        if (posts.length > 0) {
          const addedCount = await createPostsBatch(posts);
          
          results.push({
            platform,
            hashtag,
            postsFound: posts.length,
            postsAdded: addedCount,
            errors: [],
          });
          
          logger.info(`Fetched ${posts.length} posts from ${platform} for ${hashtag}`, { addedCount });
        } else {
          results.push({
            platform,
            hashtag,
            postsFound: 0,
            postsAdded: 0,
            errors: [],
          });
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        logger.error(`Error fetching from ${platform} for ${hashtag}:`, error);
        results.push({
          platform,
          hashtag,
          postsFound: 0,
          postsAdded: 0,
          errors: [errorMessage],
        });
      }
      
      // Add small delay between platform calls to respect rate limits
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  // Update last fetch timestamp
  await updateLastFetch(wallId);
  
  return results;
}

// Create worker
export function createFetchWorker(): Worker<FetchJobData, FetchResult[]> {
  const worker = new Worker<FetchJobData, FetchResult[]>(QUEUE_NAME, processFetchJob, {
    connection: redis,
    concurrency: 2, // Process 2 jobs at a time
    limiter: {
      max: 10,
      duration: 60000, // Max 10 jobs per minute
    },
  });
  
  worker.on('completed', (job) => {
    logger.info(`Fetch job ${job.id} completed`, { wallId: job.data.wallId });
  });
  
  worker.on('failed', (job, error) => {
    logger.error(`Fetch job ${job?.id} failed:`, error);
  });
  
  worker.on('error', (error) => {
    logger.error('Worker error:', error);
  });
  
  return worker;
}

// Schedule a fetch job for a wall
export async function scheduleFetchJob(wallId: string): Promise<string | undefined> {
  const wall = await getWallById(wallId);
  if (!wall || !wall.isActive) {
    logger.warn(`Cannot schedule fetch for inactive or missing wall: ${wallId}`);
    return undefined;
  }
  
  const hashtags = await getWallHashtags(wallId);
  if (hashtags.length === 0) {
    logger.warn(`No hashtags configured for wall: ${wallId}`);
    return undefined;
  }
  
  // Group hashtags by platform
  const hashtagsByPlatform = new Map<Platform | 'all', string[]>();
  
  for (const tag of hashtags) {
    const platform = tag.platform;
    const existing = hashtagsByPlatform.get(platform) ?? [];
    existing.push(tag.hashtag);
    hashtagsByPlatform.set(platform, existing);
  }
  
  // Determine which platforms to fetch from
  const platforms: Platform[] = [];
  const allHashtags = new Set<string>();
  
  for (const [platform, tags] of hashtagsByPlatform.entries()) {
    if (platform === 'all') {
      // Add all enabled platforms
      if (config.features.enableTwitter) platforms.push('twitter');
      if (config.features.enableYoutube) platforms.push('youtube');
      if (config.features.enableInstagram) platforms.push('instagram');
      tags.forEach(t => allHashtags.add(t));
    } else {
      platforms.push(platform as Platform);
      tags.forEach(t => allHashtags.add(t));
    }
  }
  
  // Deduplicate platforms
  const uniquePlatforms = [...new Set(platforms)];
  
  const job = await fetchQueue.add(
    `fetch-${wallId}`,
    {
      wallId,
      hashtags: [...allHashtags],
      platforms: uniquePlatforms,
    },
    {
      jobId: `fetch-${wallId}-${Date.now()}`,
    }
  );
  
  logger.info(`Scheduled fetch job for wall ${wallId}`, { jobId: job.id });
  
  return job.id;
}

// Schedule recurring fetch jobs for all active walls
export async function scheduleAllWallFetches(): Promise<void> {
  // This is called by the cron job in the worker
  const { getActiveWallsForFetching } = await import('../services/wallService.js');
  const walls = await getActiveWallsForFetching();
  
  logger.info(`Scheduling fetch jobs for ${walls.length} active walls`);
  
  for (const wall of walls) {
    try {
      await scheduleFetchJob(wall.id);
    } catch (error) {
      logger.error(`Failed to schedule fetch for wall ${wall.id}:`, error);
    }
    
    // Small delay between scheduling to spread the load
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
