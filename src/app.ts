import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { loadAppConfig } from './config/config.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { ForbiddenError } from './utils/errors.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { publicRouter } from './modules/public/public.routes.js';
import { publicWebsiteRouter } from './modules/website/publicWebsite.routes.js';
import { superAdminWebsiteRouter } from './modules/website/superAdminWebsite.routes.js';
import { filesRouter } from './modules/files/files.routes.js';
import { restaurantRouter } from './modules/restaurant/restaurant.routes.js';
import { staffRouter } from './modules/staff/staff.routes.js';
import { menuRouter } from './modules/menu/menu.routes.js';
import { tablesRouter } from './modules/tables/tables.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { posDraftsRouter } from './modules/orders/posDrafts.routes.js';
import { kotRouter } from './modules/kot/kot.routes.js';
import { billingRouter } from './modules/billing/billing.routes.js';
import { superAdminRouter } from './modules/superAdmin/superAdmin.routes.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';

const DEV_LOOPBACK_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export function parseAllowedCorsOrigins(rawCorsOrigin: string): string[] {
  return rawCorsOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isCorsOriginAllowed(
  origin: string | undefined,
  allowedOrigins: string[],
  nodeEnv: string
): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) return true;
  return nodeEnv === 'development' && DEV_LOOPBACK_ORIGIN_RE.test(normalized);
}

export function createApp() {
  // Validate config.json on app boot
  loadAppConfig();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Attach correlation ID & hardened defense-in-depth headers on every request
  app.use((req, res, next) => {
    const incoming = req.header('x-request-id');
    const requestId =
      incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
    })
  );

  const allowedOrigins = parseAllowedCorsOrigins(env.CORS_ORIGIN);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isCorsOriginAllowed(origin, allowedOrigins, env.NODE_ENV)) {
          callback(null, true);
        } else {
          console.warn(
            `[CORS] Blocked request from origin "${origin}". Allowed CORS_ORIGIN: ${allowedOrigins.join(', ') || '(none)'}`
          );
          callback(
            new ForbiddenError(
              `CORS origin not allowed: ${origin}`,
              'CORS_ORIGIN_NOT_ALLOWED'
            )
          );
        }
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('short'));
  }

  app.get('/api/v1/health', async (req, res) => {
    const deep = req.query.deep === 'true';
    if (!deep) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        data: {
          status: 'ok',
          uptimeSeconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString()
        }
      });
      return;
    }

    try {
      await pool.query('SELECT 1');
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        data: {
          status: 'ready',
          db: 'connected',
          uptimeSeconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString()
        }
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database health check failed',
          ...(req.requestId ? { requestId: req.requestId } : {})
        }
      });
    }
  });

  app.get('/api/v1/health/ready', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        data: {
          status: 'ready',
          db: 'connected',
          uptimeSeconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString()
        }
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database readiness check failed',
          ...(req.requestId ? { requestId: req.requestId } : {})
        }
      });
    }
  });

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/public/website', (_req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    next();
  }, publicWebsiteRouter);
  app.use('/api/v1/public', (_req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    next();
  }, publicRouter);

  // Prevent browser/proxy caching on authenticated & sensitive API responses
  app.use('/api/v1', (req, res, next) => {
    if (!req.path.startsWith('/files/') && !req.path.startsWith('/public/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/files', filesRouter);
  app.use('/api/v1/restaurant', restaurantRouter);
  app.use('/api/v1/staff', staffRouter);
  app.use('/api/v1/menu', menuRouter);
  app.use('/api/v1/tables', tablesRouter);
  app.use('/api/v1/orders', ordersRouter);
  app.use('/api/v1/pos-drafts', posDraftsRouter);
  app.use('/api/v1/kot', kotRouter);
  app.use('/api/v1/billing', billingRouter);
  app.use('/api/v1/super-admin/website', superAdminWebsiteRouter);
  app.use('/api/v1/super-admin', superAdminRouter);
  app.use('/api/v1/subscriptions', subscriptionsRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/customers', customersRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
