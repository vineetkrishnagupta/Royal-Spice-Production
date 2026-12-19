import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { loadAppConfig } from './config/config.js';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { publicRouter } from './modules/public/public.routes.js';
import { filesRouter } from './modules/files/files.routes.js';
import { restaurantRouter } from './modules/restaurant/restaurant.routes.js';
import { staffRouter } from './modules/staff/staff.routes.js';
import { menuRouter } from './modules/menu/menu.routes.js';
import { tablesRouter } from './modules/tables/tables.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { kotRouter } from './modules/kot/kot.routes.js';
import { billingRouter } from './modules/billing/billing.routes.js';
import { superAdminRouter } from './modules/superAdmin/superAdmin.routes.js';
import { subscriptionsRouter } from './modules/subscriptions/subscriptions.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';

export function createApp() {
  // Validate config.json on app boot
  loadAppConfig();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('CORS origin not allowed'));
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

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString()
      }
    });
  });

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/public', publicRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/files', filesRouter);
  app.use('/api/v1/restaurant', restaurantRouter);
  app.use('/api/v1/staff', staffRouter);
  app.use('/api/v1/menu', menuRouter);
  app.use('/api/v1/tables', tablesRouter);
  app.use('/api/v1/orders', ordersRouter);
  app.use('/api/v1/kot', kotRouter);
  app.use('/api/v1/billing', billingRouter);
  app.use('/api/v1/super-admin', superAdminRouter);
  app.use('/api/v1/subscriptions', subscriptionsRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/customers', customersRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
