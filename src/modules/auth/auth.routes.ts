import { Router } from 'express';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import { authenticate, loadUserAuthContext } from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import {
  changeUserPassword,
  loginUser,
  logoutSession,
  refreshSession,
  registerRestaurant,
  requestPasswordReset,
  resetPasswordWithToken
} from './auth.service.js';
import { clearRefreshCookie, REFRESH_COOKIE_NAME, setRefreshCookie } from './auth.tokens.js';

export const authRouter = Router();

const cfg = loadAppConfig();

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
    mobile: z.string().trim().min(8).max(20),
    email: z.string().trim().email().optional().or(z.literal('')),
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
    setRefreshCookie(res, result.refreshToken);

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
    setRefreshCookie(res, result.refreshToken);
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
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const result = await refreshSession(rawToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        session: result.session
      }
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutSession(rawToken);
    clearRefreshCookie(res);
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

authRouter.post('/change-password', authenticate, validateBody(ChangePasswordSchema), async (req, res, next) => {
  try {
    await changeUserPassword(req.auth!.userId, req.body.currentPassword, req.body.newPassword, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    clearRefreshCookie(res);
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
