import { Router, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import { withAuthBypassContext, withTenantContext } from '../../db/pool.js';
import { authenticate, loadUserAuthContext } from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import {
  indianMobileSchema,
  optionalEmailSchema,
  optionalIndianMobileSchema
} from '../../utils/validators.js';
import { storeUploadedImage } from '../files/storage.service.js';
import {
  changeUserPassword,
  loginUser,
  logoutSession,
  refreshSession,
  registerRestaurant,
  requestPasswordReset,
  resetPasswordWithToken
} from './auth.service.js';
import {
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
  SA_REFRESH_COOKIE_NAME,
  setRefreshCookie
} from './auth.tokens.js';

function resolveRequestedScope(req: Request): 'tenant_user' | 'super_admin' | undefined {
  const hdr = req.header('x-app-scope');
  if (hdr === 'tenant_user' || hdr === 'super_admin') return hdr;
  return undefined;
}

export const authRouter = Router();

const cfg = loadAppConfig();
const uploadProfilePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: cfg.uploads.maxImageSizeMb * 1024 * 1024 }
});

const UpdateMyProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  mobile: optionalIndianMobileSchema,
  email: optionalEmailSchema,
  designation: z.preprocess((val) => {
    if (val === undefined || val === null) return val;
    if (typeof val !== 'string') return val;
    const t = val.trim();
    return t === '' ? null : t;
  }, z.string().max(100).nullable().optional())
});

const RegisterSchema = z
  .object({
    restaurantName: z.string().trim().min(2).max(150),
    restaurantCode: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]+$/i, 'Restaurant code may contain only letters, numbers, and hyphens')
      .min(3)
      .max(40)
      .optional()
      .or(z.literal('')),
    ownerName: z.string().trim().min(2).max(150),
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, and hyphens')
      .min(3)
      .max(60),
    password: z.string().min(cfg.auth.minPasswordLength).max(128),
    confirmPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
    mobile: indianMobileSchema,
    email: optionalEmailSchema,
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    businessType: z.string().trim().max(50).optional(),
    planCode: z.string().trim().max(60).optional(),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the terms of service' })
    })
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

const LoginSchema = z.object({
  loginType: z.enum(['restaurant', 'super_admin']).default('restaurant'),
  restaurantCode: z.string().trim().optional(),
  username: z.string().trim().min(1),
  password: z.string().min(1)
});

const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
    confirmPassword: z.string().min(cfg.auth.minPasswordLength).max(128)
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

const ForgotPasswordSchema = z.object({
  loginType: z.enum(['restaurant', 'super_admin']).default('restaurant'),
  restaurantCode: z.string().trim().optional(),
  username: z.string().trim().min(1)
});

const ResetPasswordSchema = z
  .object({
    token: z.string().trim().min(10),
    newPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
    confirmPassword: z.string().min(cfg.auth.minPasswordLength).max(128)
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

authRouter.post('/register', authRateLimiter, validateBody(RegisterSchema), async (req, res, next) => {
  try {
    const result = await registerRestaurant(
      {
        ...req.body,
        restaurantCode: req.body.restaurantCode || undefined,
        email: req.body.email || undefined
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent')
      }
    );
    const session = await loadUserAuthContext(result.userId);
    setRefreshCookie(res, result.refreshToken, 'tenant_user');

    res.status(201).json({
      success: true,
      data: {
        accessToken: result.accessToken,
        restaurantCode: result.restaurantCode,
        session
      }
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimiter, validateBody(LoginSchema), async (req, res, next) => {
  try {
    const result = await loginUser({
      ...req.body,
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    setRefreshCookie(res, result.refreshToken, result.session.scope);
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        session: result.session
      }
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  const requestedScope = resolveRequestedScope(req);
  try {
    const rawToken =
      requestedScope === 'super_admin'
        ? (req.cookies?.[SA_REFRESH_COOKIE_NAME] as string | undefined)
        : requestedScope === 'tenant_user'
        ? (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined)
        : ((req.cookies?.[REFRESH_COOKIE_NAME] ?? req.cookies?.[SA_REFRESH_COOKIE_NAME]) as string | undefined);

    const result = await refreshSession(rawToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    setRefreshCookie(res, result.refreshToken, result.session.scope);
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        session: result.session
      }
    });
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      clearRefreshCookie(res, requestedScope);
    }
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const requestedScope = resolveRequestedScope(req);
    const rawToken =
      requestedScope === 'super_admin'
        ? (req.cookies?.[SA_REFRESH_COOKIE_NAME] as string | undefined)
        : requestedScope === 'tenant_user'
        ? (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined)
        : ((req.cookies?.[REFRESH_COOKIE_NAME] ?? req.cookies?.[SA_REFRESH_COOKIE_NAME]) as string | undefined);
    await logoutSession(rawToken);
    clearRefreshCookie(res, requestedScope);
    res.json({ success: true, data: { loggedOut: true } });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, (req, res) => {
  res.json({
    success: true,
    data: {
      session: req.auth
    }
  });
});

authRouter.patch('/profile', authenticate, validateBody(UpdateMyProfileSchema), async (req, res, next) => {
  try {
    const b = req.body;
    const userId = req.auth!.userId;
    const tenantId = req.auth!.tenantId;

    const updateFn = async (client: any) => {
      await client.query(
        `UPDATE app_users
         SET full_name = $1,
             mobile = $2,
             email = $3,
             designation = $4
         WHERE id = $5 AND archived_at IS NULL`,
        [
          b.fullName.trim(),
          b.mobile ?? null,
          b.email ?? null,
          b.designation ?? null,
          userId
        ]
      );

      if (tenantId) {
        await writeAuditLog(client, {
          tenantId,
          actorUserId: userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'USER_PROFILE_UPDATED',
          entityType: 'app_user',
          entityId: userId,
          summary: `Updated own user profile (${b.fullName.trim()})`,
          ipAddress: req.ip
        });
      }
    };

    if (tenantId) {
      await withTenantContext(tenantId, updateFn);
    } else {
      await withAuthBypassContext(updateFn);
    }

    const session = await loadUserAuthContext(userId);
    res.json({
      success: true,
      data: { session }
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/profile/photo',
  authenticate,
  uploadProfilePhoto.single('photo'),
  async (req, res, next) => {
    try {
      if (!req.auth!.tenantId) {
        throw new ForbiddenError('Profile photo upload is available for restaurant user accounts');
      }
      if (!req.file) {
        throw new BadRequestError('Profile photo image file is required (field: photo)');
      }

      const tenantId = req.auth!.tenantId;
      const userId = req.auth!.userId;
      const stored = await storeUploadedImage({
        tenantId,
        entityType: 'staff_photo',
        file: req.file,
        maxSizeMb: cfg.uploads.maxImageSizeMb
      });

      await withTenantContext(tenantId, async (client) => {
        await client.query(
          `INSERT INTO file_uploads (
            id, tenant_id, uploaded_by_user_id, storage_provider, storage_bucket,
            storage_path, public_url, original_filename, mime_type, size_bytes, entity_type, entity_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'staff_photo', $11)`,
          [
            stored.fileId,
            tenantId,
            userId,
            stored.storageProvider,
            stored.storageBucket,
            stored.storagePath,
            stored.publicUrl,
            req.file!.originalname,
            req.file!.mimetype,
            req.file!.size,
            userId
          ]
        );

        await client.query(
          `UPDATE app_users SET photo_file_id = $1, photo_url = $2 WHERE id = $3 AND tenant_id = $4`,
          [stored.fileId, stored.publicUrl, userId, tenantId]
        );

        await writeAuditLog(client, {
          tenantId,
          actorUserId: userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'USER_PHOTO_UPDATED',
          entityType: 'app_user',
          entityId: userId,
          summary: `Updated own profile photo (${req.auth!.username})`,
          ipAddress: req.ip
        });
      });

      const session = await loadUserAuthContext(userId);
      res.status(201).json({
        success: true,
        data: {
          photoUrl: stored.publicUrl,
          session
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/change-password', authenticate, validateBody(ChangePasswordSchema), async (req, res, next) => {
  try {
    await changeUserPassword(req.auth!.userId, req.body.currentPassword, req.body.newPassword, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    clearRefreshCookie(res, req.auth!.scope);
    res.json({
      success: true,
      data: { message: 'Password updated successfully. Please log in again.' }
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', authRateLimiter, validateBody(ForgotPasswordSchema), async (req, res, next) => {
  try {
    await requestPasswordReset({
      ...req.body,
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: {
        message:
          'If a matching account exists, your reset request has been logged. Staff members should contact their Restaurant Owner/Manager; Restaurant Owners can request a secure reset token from the Platform Super Admin.'
      }
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authRateLimiter, validateBody(ResetPasswordSchema), async (req, res, next) => {
  try {
    await resetPasswordWithToken(req.body.token, req.body.newPassword, { ipAddress: req.ip });
    res.json({
      success: true,
      data: { message: 'Password has been reset successfully. You may now log in.' }
    });
  } catch (err) {
    next(err);
  }
});
