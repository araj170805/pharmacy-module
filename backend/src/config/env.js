import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const nonPlaceholder = (fieldName) =>
  z
    .string({ required_error: `${fieldName} is required` })
    .min(1, `${fieldName} cannot be empty`)
    .refine((val) => !val.startsWith('REPLACE_WITH_'), {
      message: `${fieldName} still contains a placeholder value. Please set a real value in backend/.env`,
    });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: nonPlaceholder('MONGODB_URI'),
  JWT_ACCESS_SECRET: nonPlaceholder('JWT_ACCESS_SECRET').refine(
    (v) => v.length >= 16,
    'JWT_ACCESS_SECRET must be at least 16 characters'
  ),
  JWT_REFRESH_SECRET: nonPlaceholder('JWT_REFRESH_SECRET').refine(
    (v) => v.length >= 16,
    'JWT_REFRESH_SECRET must be at least 16 characters'
  ),
  ACCESS_TOKEN_EXPIRY: z.string().min(1).default('15m'),
  REFRESH_TOKEN_EXPIRY: z.string().min(1).default('7d'),
  FRONTEND_URL: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
    .refine(
      (origins) =>
        origins.length > 0 &&
        origins.every((origin) => {
          try {
            const parsed = new URL(origin);
            return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin;
          } catch {
            return false;
          }
        }),
      'FRONTEND_URL must contain comma-separated HTTP(S) origins without paths'
    ),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_FILE_SIZE: z.coerce.number().int().positive().default(10485760),
  CLINIC_ID: nonPlaceholder('CLINIC_ID'),
  ENABLE_CRON_JOBS: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.string().optional().default(''),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default(''),
});

let cachedEnv = null;

export function loadEnv(forceReload = false) {
  if (cachedEnv && !forceReload) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getEnv() {
  return loadEnv(false);
}
