import { z } from "zod";

export const CreateProjectSchema = z.object({
  // Reserved-slug validation runs in the service against the composed
  // `{team}-{project}` slug — that's what becomes the subdomain.
  slug: z
    .string()
    .min(1, "Slug is required")
    .regex(/^[a-z0-9-]+$/, {
      message:
        "Slug must contain only lowercase letters, numbers, and hyphens",
    }),
});

export type CreateProjectDto = z.infer<typeof CreateProjectSchema>;
