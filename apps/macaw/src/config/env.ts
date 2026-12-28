import { z } from "zod";

export const EnvSchema = z.object({
  PORT: z.coerce.number().positive().optional(),
  NEXT_PUBLIC_APP_ENV: z.enum(["development", "production", "test", "staging"]),
  NEXT_PUBLIC_API_URL: z.url(),
  /**
   * Base domain for project subdomain routing (e.g. `calamo.dev` in production,
   * `localhost:3001` in local dev with wildcard DNS). Required.
   * Project API URLs are built as `https://{slug}.{domain}/api/...`.
   */
  NEXT_PUBLIC_API_BASE_DOMAIN: z.string().min(1),
});

export const validateEnv = () => EnvSchema.safeParse(process.env);

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace NodeJS {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface ProcessEnv extends z.infer<typeof EnvSchema> {}
  }
}
