import { Router, Request, Response, NextFunction } from 'express';
import { param, body, validationResult } from 'express-validator';
import * as postService from '../services/postService.js';
import * as wallService from '../services/wallService.js';
import { ApiResponse, PostStatus } from '../types/index.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { AppError, NotFoundError } from '../middleware/errorHandler.js';

const router = Router();

/**
 * @swagger
 * /api/posts/{id}:
 *   get:
 *     summary: Get post by ID
 *     tags: [Posts]
 */
router.get(
  '/:id',
  [param('id').isUUID()],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      const post = await postService.getPostById(req.params['id'] ?? '');
      
      if (!post) {
        throw new NotFoundError('Post');
      }
      
      res.json({
        success: true,
        data: post,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/posts/{id}/moderate:
 *   post:
 *     summary: Moderate a post (approve/reject/hide)
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/moderate',
  authenticate,
  authorize('admin', 'moderator'),
  [
    param('id').isUUID(),
    body('action').isIn(['approve', 'reject', 'hide']),
    body('reason').optional().isString().trim(),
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
      
      const post = await postService.getPostById(req.params['id'] ?? '');
      
      if (!post) {
        throw new NotFoundError('Post');
      }
      
      // Verify user has access to this wall
      const wall = await wallService.getWallById(post.wallId);
      if (!wall || wall.organizationId !== req.user.organizationId) {
        throw new NotFoundError('Post');
      }
      
      const actionMap: Record<string, PostStatus> = {
        'approve': 'approved',
        'reject': 'rejected',
        'hide': 'hidden',
      };
      
      const status = actionMap[req.body.action as string];
      if (!status) {
        throw new AppError('Invalid action', 400, 'VALIDATION_ERROR');
      }
      
      const updatedPost = await postService.moderatePost(
        post.id,
        status,
        req.user.userId,
        req.body.reason as string | undefined
      );
      
      res.json({
        success: true,
        data: updatedPost,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/posts/{id}/pin:
 *   post:
 *     summary: Pin/unpin a post
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:id/pin',
  authenticate,
  authorize('admin', 'moderator'),
  [
    param('id').isUUID(),
    body('isPinned').isBoolean(),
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
      
      const post = await postService.getPostById(req.params['id'] ?? '');
      
      if (!post) {
        throw new NotFoundError('Post');
      }
      
      // Verify user has access to this wall
      const wall = await wallService.getWallById(post.wallId);
      if (!wall || wall.organizationId !== req.user.organizationId) {
        throw new NotFoundError('Post');
      }
      
      const updatedPost = await postService.pinPost(post.id, req.body.isPinned as boolean);
      
      res.json({
        success: true,
        data: updatedPost,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/posts/{id}:
 *   delete:
 *     summary: Delete a post
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  [param('id').isUUID()],
  async (req: Request, res: Response<ApiResponse>, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new AppError('Not authenticated', 401, 'UNAUTHORIZED');
      }
      
      const post = await postService.getPostById(req.params['id'] ?? '');
      
      if (!post) {
        throw new NotFoundError('Post');
      }
      
      // Verify user has access to this wall
      const wall = await wallService.getWallById(post.wallId);
      if (!wall || wall.organizationId !== req.user.organizationId) {
        throw new NotFoundError('Post');
      }
      
      await postService.deletePost(post.id);
      
      res.json({
        success: true,
        data: { message: 'Post deleted successfully' },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /api/posts/bulk/moderate:
 *   post:
 *     summary: Bulk moderate posts
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/bulk/moderate',
  authenticate,
  authorize('admin', 'moderator'),
  [
    body('postIds').isArray({ min: 1, max: 100 }),
    body('postIds.*').isUUID(),
    body('action').isIn(['approve', 'reject', 'hide']),
    body('reason').optional().isString().trim(),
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
      
      const actionMap: Record<string, PostStatus> = {
        'approve': 'approved',
        'reject': 'rejected',
        'hide': 'hidden',
      };
      
      const status = actionMap[req.body.action as string];
      if (!status) {
        throw new AppError('Invalid action', 400, 'VALIDATION_ERROR');
      }
      
      const results: Array<{ id: string; success: boolean; error?: string }> = [];
      
      for (const postId of req.body.postIds as string[]) {
        try {
          const post = await postService.getPostById(postId);
          
          if (!post) {
            results.push({ id: postId, success: false, error: 'Post not found' });
            continue;
          }
          
          // Verify user has access to this wall
          const wall = await wallService.getWallById(post.wallId);
          if (!wall || wall.organizationId !== req.user.organizationId) {
            results.push({ id: postId, success: false, error: 'Access denied' });
            continue;
          }
          
          await postService.moderatePost(
            postId,
            status,
            req.user.userId,
            req.body.reason as string | undefined
          );
          
          results.push({ id: postId, success: true });
        } catch {
          results.push({ id: postId, success: false, error: 'Unknown error' });
        }
      }
      
      const successCount = results.filter(r => r.success).length;
      
      res.json({
        success: true,
        data: {
          total: results.length,
          successful: successCount,
          failed: results.length - successCount,
          results,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
