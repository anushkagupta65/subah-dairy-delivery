import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .default('postgresql://subah:subah_dev_password@localhost:5432/subah_db?schema=public'),
  APP_TIMEZONE: z.literal('Asia/Kolkata').default('Asia/Kolkata'),

  // Auth
  JWT_SECRET: z.string().min(16).default('dev-only-jwt-secret-change-me'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(720),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Fixed mock OTP for the assessment. No SMS is ever sent. */
  MOCK_OTP: z.string().regex(/^\d{6}$/).default('123456'),

  // Rider offline evidence
  SHIFT_TOKEN_SECRET: z.string().min(16).default('dev-only-shift-secret-change-me'),
  /** How long after the lockout a queued offline action may still be synced. */
  OFFLINE_SYNC_GRACE_MINUTES: z.coerce.number().int().min(0).max(24 * 60).default(180),

  // Razorpay (test mode). Empty = payments disabled, reported honestly by the API.
  // Test mode only: a live key (rzp_live_…) is refused at startup.
  RAZORPAY_KEY_ID: z
    .string()
    .default('')
    .refine((v) => v === '' || v.startsWith('rzp_test_'), 'RAZORPAY_KEY_ID must be a Razorpay TEST key (rzp_test_…); live keys are not allowed'),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),

  /** Run the background cutoff/lockout ticker (disabled in tests). */
  ENABLE_JOBS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (
  parsed.data.NODE_ENV === 'production' &&
  (parsed.data.JWT_SECRET.startsWith('dev-only') || parsed.data.SHIFT_TOKEN_SECRET.startsWith('dev-only'))
) {
  console.error('JWT_SECRET and SHIFT_TOKEN_SECRET must be set in production.');
  process.exit(1);
}

export const env = parsed.data;
export const razorpayConfigured = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
