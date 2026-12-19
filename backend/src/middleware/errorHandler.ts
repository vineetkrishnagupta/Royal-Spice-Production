import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'API endpoint not found',
      ...(req.requestId ? { requestId: req.requestId } : {})
    }
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId;

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        ...(requestId ? { requestId } : {}),
        details: err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message
        }))
      }
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(requestId ? { requestId } : {}),
        ...(err.details ? { details: err.details } : {})
      }
    });
    return;
  }

  // Handle PostgreSQL constraint & RLS errors cleanly
  const pgErr = err as { code?: string; detail?: string; message?: string };
  if (pgErr?.code === '23505') {
    res.status(409).json({
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'A record with this unique value already exists',
        ...(requestId ? { requestId } : {})
      }
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      success: false,
      error: {
        code: 'REFERENCE_ERROR',
        message: 'Referenced record does not exist or cannot be removed while in use',
        ...(requestId ? { requestId } : {})
      }
    });
    return;
  }
  if (pgErr?.code === '42501') {
    res.status(403).json({
      success: false,
      error: {
        code: 'RLS_FORBIDDEN',
        message: 'Database security policy denied access to this resource',
        ...(requestId ? { requestId } : {})
      }
    });
    return;
  }

  console.error(`Unhandled API Error [${requestId || 'no-req-id'}]:`, err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : (pgErr?.message || 'Internal Server Error'),
      ...(requestId ? { requestId } : {})
    }
  });
}
