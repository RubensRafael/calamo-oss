import { z } from 'zod';

/** Multi-key ordering: array of `{ field, direction }`, default direction `asc`. */
export const orderBySchema = z
  .array(
    z.object({
      field: z.string().min(1),
      direction: z.enum(['asc', 'desc']).default('asc'),
    }),
  )
  .default([]);

export type OrderByInput = z.infer<typeof orderBySchema>;
