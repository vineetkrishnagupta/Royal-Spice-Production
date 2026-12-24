import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load backend/.env (and optional root ../.env fallback for local convenience)
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PUBLIC_API_URL: z.string().optional().default(''),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174,http://localhost:3000'),
  WEBSITE_URL: z.string().optional().default('http://localhost:3000'),
  WEBSITE_REVALIDATE_URL: z.string().optional().default(''),
  WEBSITE_REVALIDATE_SECRET: z.string().optional().default(''),
  CONFIG_PATH: z.string().optional().default('./config.json'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_SSL: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  SUPER_ADMIN_USERNAME: z.string().default('superadmin'),
  SUPER_ADMIN_PASSWORD: z.string().default('ChangeMe@12345'),
  SUPER_ADMIN_FULL_NAME: z.string().default('Platform Administrator'),
  SUPER_ADMIN_EMAIL: z.string().optional(),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SUPABASE_STORAGE_BUCKET: z.string().optional().default('restaurant-assets'),
  UPLOAD_LOCAL_DIR: z.string().optional().default('./uploads')
}).superRefine((data, ctx) => {
  if (data.NODE_ENV === 'production') {
    if (
      data.JWT_ACCESS_SECRET.length < 32 ||
      /replace-with|changeme|change_me|example/i.test(data.JWT_ACCESS_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'Production JWT_ACCESS_SECRET must be at least 32 characters and not a placeholder value'
      });
    }
    if (data.SUPER_ADMIN_PASSWORD === 'ChangeMe@12345') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SUPER_ADMIN_PASSWORD'],
        message: 'Default SUPER_ADMIN_PASSWORD is not allowed in production'
      });
    }
  }
});

function parseEnv() {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    const details = result.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw new Error(`Invalid environment variables: ${details}`);
  }
  return result.data;
}

export const env = parseEnv();
