import { Router, Request, Response, NextFunction } from 'express';
import { body, param, query as queryValidator, validationResult } from 'express-validator';
import * as wallService from '../services/wallService.js';
import * as postService from '../services/postService.js';
import { ApiResponse, Platform } from '../types/index.js';
import { authenticate, authorize, optionalAuth } from '../middleware/auth.js';
import { AppError, NotFoundError } from '../middleware/errorHandler.js';

const router = Router();

/**
 * @swagger
 * /api/walls:
 *   get:
 *     summary: Get all walls for organization
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of walls
 */
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const walls = await wallService.getWallsByOrganization(req.user.organizationId);
      
      res.json({
        success: true,
        data: walls,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls:
 *   post:
 *     summary: Create a new wall
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/',
  authenticate,
  authorize('admin'),
  [
    body('name').isString().trim().isLength({ min: 1, max: 255 }),
    body('slug').isString().trim().isLength({ min: 1, max: 100 }).matches(/^[a-z0-9-]+$/),
    body('description').optional().isString().trim(),
    body('hashtags').optional().isArray(),
    body('settings').optional().isObject(),
  ],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new AppError('Validation error', 400, 'VALIDATION_ERROR', errors.array());
      }
      
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      // Check if slug already exists
      const existingWall = await wallService.getWallBySlug(
        req.body.slug as string,
        req.user.organizationId
      );
      
      if (existingWall) {
        throw new AppError('Wall slug already exists', 409, 'CONFLICT');
      }
      
      const wall = await wallService.createWall({
        organizationId: req.user.organizationId,
        name: req.body.name as string,
        slug: req.body.slug as string,
        description: req.body.description as string | undefined,
        settings: req.body.settings,
      });
      
      // Add hashtags if provided
      if (Array.isArray(req.body.hashtags)) {
        for (const hashtag of req.body.hashtags as string[]) {
          await wallService.addWallHashtag(wall.id, hashtag, 'all');
        }
      }
      
      res.status(201).json({
        success: true,
        data: wall,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}:
 *   get:
 *     summary: Get wall by slug (public)
 *     tags: [Walls]
 */
router.get(
  '/:slug',
  optionalAuth,
  [param('slug').isString().trim()],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const wall = await wallService.getWallBySlug(req.params['slug'] ?? '');
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      // Check if wall is public or user has access
      if (!wall.isPublic && !req.user) {
        throw new NotFoundError('Wall');
      }
      
      if (!wall.isPublic && req.user && req.user.organizationId !== wall.organizationId) {
        throw new NotFoundError('Wall');
      }
      
      const hashtags = await wallService.getWallHashtags(wall.id);
      const stats = await postService.getPostStats(wall.id);
      
      res.json({
        success: true,
        data: {
          ...wall,
          hashtags,
          stats,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}:
 *   put:
 *     summary: Update wall
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/:slug',
  authenticate,
  authorize('admin'),
  [
    param('slug').isString().trim(),
    body('name').optional().isString().trim().isLength({ min: 1, max: 255 }),
    body('description').optional().isString().trim(),
    body('isActive').optional().isBoolean(),
    body('isPublic').optional().isBoolean(),
    body('settings').optional().isObject(),
    body('customCss').optional().isString(),
  ],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new AppError('Validation error', 400, 'VALIDATION_ERROR', errors.array());
      }
      
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const wall = await wallService.getWallBySlug(
        req.params['slug'] ?? '',
        req.user.organizationId
      );
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      const updatedWall = await wallService.updateWall(wall.id, {
        name: req.body.name,
        description: req.body.description,
        isActive: req.body.isActive,
        isPublic: req.body.isPublic,
        settings: req.body.settings,
        customCss: req.body.customCss,
      });
      
      res.json({
        success: true,
        data: updatedWall,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}:
 *   delete:
 *     summary: Delete wall
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/:slug',
  authenticate,
  authorize('admin'),
  [param('slug').isString().trim()],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const wall = await wallService.getWallBySlug(
        req.params['slug'] ?? '',
        req.user.organizationId
      );
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      await wallService.deleteWall(wall.id);
      
      res.json({
        success: true,
        data: { message: 'Wall deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}/hashtags:
 *   get:
 *     summary: Get wall hashtags
 *     tags: [Walls]
 */
router.get(
  '/:slug/hashtags',
  optionalAuth,
  [param('slug').isString().trim()],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const wall = await wallService.getWallBySlug(req.params['slug'] ?? '');
      
      if (!wall || (!wall.isPublic && !req.user)) {
        throw new NotFoundError('Wall');
      }
      
      const hashtags = await wallService.getWallHashtags(wall.id);
      
      res.json({
        success: true,
        data: hashtags,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}/hashtags:
 *   post:
 *     summary: Add hashtag to wall
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:slug/hashtags',
  authenticate,
  authorize('admin'),
  [
    param('slug').isString().trim(),
    body('hashtag').isString().trim().isLength({ min: 1, max: 255 }),
    body('platform').optional().isIn(['twitter', 'instagram', 'youtube', 'all']),
  ],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new AppError('Validation error', 400, 'VALIDATION_ERROR', errors.array());
      }
      
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const wall = await wallService.getWallBySlug(
        req.params['slug'] ?? '',
        req.user.organizationId
      );
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      const hashtag = await wallService.addWallHashtag(
        wall.id,
        req.body.hashtag as string,
        (req.body.platform as Platform | 'all') ?? 'all'
      );
      
      res.status(201).json({
        success: true,
        data: hashtag,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}/hashtags/{hashtagId}:
 *   delete:
 *     summary: Remove hashtag from wall
 *     tags: [Walls]
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/:slug/hashtags/:hashtagId',
  authenticate,
  authorize('admin'),
  [
    param('slug').isString().trim(),
    param('hashtagId').isUUID(),
  ],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const wall = await wallService.getWallBySlug(
        req.params['slug'] ?? '',
        req.user.organizationId
      );
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      const deleted = await wallService.removeWallHashtag(wall.id, req.params['hashtagId'] ?? '');
      
      if (!deleted) {
        throw new NotFoundError('Hashtag');
      }
      
      res.json({
        success: true,
        data: { message: 'Hashtag removed successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/walls/{slug}/posts:
 *   get:
 *     summary: Get wall posts (public for approved, auth required for pending/rejected)
 *     tags: [Walls]
 */
router.get(
  '/:slug/posts',
  optionalAuth,
  [
    param('slug').isString().trim(),
    queryValidator('status').optional().isIn(['pending', 'approved', 'rejected', 'hidden']),
    queryValidator('platform').optional().isIn(['twitter', 'instagram', 'youtube']),
    queryValidator('hashtag').optional().isString(),
    queryValidator('search').optional().isString(),
    queryValidator('page').optional().isInt({ min: 1 }),
    queryValidator('limit').optional().isInt({ min: 1, max: 100 }),
    queryValidator('sortBy').optional().isIn(['created_at', 'posted_at', 'likes_count', 'priority']),
    queryValidator('sortOrder').optional().isIn(['asc', 'desc']),
  ],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const wall = await wallService.getWallBySlug(req.params['slug'] ?? '');
      
      if (!wall) {
        throw new NotFoundError('Wall');
      }
      
      // Public users can only see approved posts on public walls
      let status = req.query['status'] as string | undefined;
      
      if (!wall.isPublic && !req.user) {
        throw new NotFoundError('Wall');
      }
      
      if (!req.user || (req.user.organizationId !== wall.organizationId)) {
        // Non-authenticated or different org users can only see approved posts
        status = 'approved';
      }
      
      const posts = await postService.getPosts({
        wallId: wall.id,
        status: status as postService.GetPostsOptions['status'],
        platform: req.query['platform'] as Platform | undefined,
        hashtag: req.query['hashtag'] as string | undefined,
        search: req.query['search'] as string | undefined,
        page: parseInt(req.query['page'] as string, 10) || 1,
        limit: parseInt(req.query['limit'] as string, 10) || 20,
        sortBy: req.query['sortBy'] as postService.GetPostsOptions['sortBy'],
        sortOrder: req.query['sortOrder'] as 'asc' | 'desc' | undefined,
      });
      
      res.json({
        success: true,
        data: posts.items,
        meta: posts.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
