import { z } from 'zod';

export const EnvSchema = z.object({
  PORT: z.coerce.number().positive(),
  NODE_ENV: z.enum(['development', 'production', 'test', 'staging']),
  JWT_SECRET: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().min(1),
  /** Canonical public base URL of this Hawk instance, used in OAuth discovery documents and WWW-Authenticate headers. */
  HAWK_PUBLIC_URL: z.url(),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_MODEL: z.string().min(1),
  NEON_API_KEY: z.string().min(1),
  NEON_ORG_ID: z.string().min(1),
  REDIS_URL: z.string().min(1),
  MONGODB_URL: z.string().min(1),
  /** Shared Postgres for BASE-plan customer data. Use the same value as DATABASE_URL in dev. */
  BASE_PLAN_SHARED_DATABASE_URL: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  RESEND_WEBHOOK_SECRET: z.string().min(1),
  ADMIN_JWT_SECRET: z.string().min(1),
});

// eslint-disable-next-line no-restricted-syntax
export const appEnv = EnvSchema.parse(process.env);

/** Returns the canonical public base URL of this Hawk instance (no trailing slash). */
export function getHawkPublicUrl(): string {
  return appEnv.HAWK_PUBLIC_URL.replace(/\/$/, '');
}

type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high';

export function getReasoningSettings(effort: ReasoningEffort = 'minimal') {
  return { reasoning: { effort } };
}
