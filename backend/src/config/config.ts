import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { env } from './env.js';

const FORBIDDEN_SECRET_KEYS = [
  'service_role',
  'serviceRole',
  'jwtSecret',
  'jwt_secret',
  'databaseUrl',
  'database_url',
  'dbPassword',
  'db_password',
  'supabaseKey',
  'supabase_key',
  'secret'
];

const AppConfigSchema = z.object({
  app: z.object({
    name: z.string().min(1),
    defaultCurrency: z.string().min(1).default('INR'),
    defaultTimeZone: z.string().min(1).default('Asia/Kolkata'),
    defaultLocale: z.string().min(1).default('en-IN'),
    supportEmail: z.string().email().optional().default('support@example.com')
  }),
  features: z.object({
    enableDelivery: z.boolean().default(true),
    enableTableManagement: z.boolean().default(true),
    enableSubscriptions: z.boolean().default(true),
    enableCsvExport: z.boolean().default(true),
    requireEmailOnRegistration: z.boolean().default(false),
    enableSplitPayments: z.boolean().default(true),
    enablePartialPayments: z.boolean().default(true)
  }),
  printing: z.object({
    defaultPaperWidth: z.enum(['58mm', '80mm', 'A4']).default('80mm'),
    supportedPaperWidths: z.array(z.enum(['58mm', '80mm', 'A4'])).default(['58mm', '80mm', 'A4']),
    showLogo: z.boolean().default(true),
    showReprintWatermark: z.boolean().default(true)
  }),
  gst: z.object({
    defaultRates: z.array(z.number().min(0).max(100)).min(1),
    defaultTaxRate: z.number().min(0).max(100).default(5),
    allowRestaurantOverrides: z.boolean().default(true),
    defaultTaxMode: z.enum(['cgst_sgst', 'igst']).default('cgst_sgst')
  }),
  auth: z.object({
    accessTokenTtlMinutes: z.number().int().min(1).max(120).default(15),
    refreshTokenTtlDays: z.number().int().min(1).max(90).default(7),
    maxFailedLoginAttempts: z.number().int().min(3).max(20).default(5),
    lockoutMinutes: z.number().int().min(1).max(120).default(15),
    minPasswordLength: z.number().int().min(6).max(64).default(8)
  }),
  subscriptions: z.object({
    defaultTrialPlanCode: z.string().min(1).default('trial'),
    defaultGracePeriodDays: z.number().int().min(0).max(60).default(7)
  }),
  uploads: z.object({
    maxLogoSizeMb: z.number().positive().max(10).default(2),
    maxImageSizeMb: z.number().positive().max(10).default(3),
    allowedMimeTypes: z.array(z.string()).default(['image/png', 'image/jpeg', 'image/webp'])
  })
});

export type AppConfig = z.infer<typeof AppConfigSchema>;

function assertNoSecretsInConfig(obj: unknown, pathPrefix = ''): void {
  if (!obj || typeof obj !== 'object') return;
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const fullKey = pathPrefix ? `${pathPrefix}.${key}` : key;
    const lower = key.toLowerCase();
    if (FORBIDDEN_SECRET_KEYS.some((forbidden) => lower.includes(forbidden.toLowerCase()))) {
      throw new Error(`Security violation: Secret-like key "${fullKey}" is forbidden in config.json. Move secrets to environment variables.`);
    }
    if (typeof value === 'object' && value !== null) {
      assertNoSecretsInConfig(value, fullKey);
    }
  }
}

function resolveConfigPath(): string {
  const candidates = [
    env.CONFIG_PATH ? path.resolve(process.cwd(), env.CONFIG_PATH) : null,
    path.resolve(process.cwd(), 'config.json'),
    path.resolve(import.meta.dirname, '../../config.json')
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Unable to locate config.json. Checked: ${candidates.join(', ')}`);
}

let cachedConfig: AppConfig | null = null;

export function loadAppConfig(forceReload = false): AppConfig {
  if (cachedConfig && !forceReload) return cachedConfig;

  const configPath = resolveConfigPath();
  const rawJson = fs.readFileSync(configPath, 'utf-8');
  const parsedRaw = JSON.parse(rawJson);
  assertNoSecretsInConfig(parsedRaw);

  const result = AppConfigSchema.safeParse(parsedRaw);
  if (!result.success) {
    throw new Error(`Invalid config.json at ${configPath}: ${result.error.message}`);
  }

  cachedConfig = result.data;
  return cachedConfig;
}

export function getPublicConfig() {
  const cfg = loadAppConfig();
  return {
    app: cfg.app,
    features: cfg.features,
    printing: cfg.printing,
    gst: cfg.gst,
    auth: {
      minPasswordLength: cfg.auth.minPasswordLength
    },
    uploads: cfg.uploads
  };
}
