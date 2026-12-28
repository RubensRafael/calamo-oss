import { z } from "zod";
import { SNAKE_CASE_PATTERN } from "../../helpers/patterns";

export const CreateEndUserTokenSchema = z.object({
  name: z.string().min(1).max(100),
  /** Slugs of scope groups restricting this token. Empty or omitted means full project access. */
  scopeGroups: z.array(z.string().regex(SNAKE_CASE_PATTERN)).optional(),
  expiresAt: z.coerce.date().optional(),
  /** Arbitrary JSON payload attached to the token. Max 4KB. */
  metadata: z
    .unknown()
    .refine(
      (val) => val === undefined || JSON.stringify(val).length <= 4096,
      "Metadata exceeds 4KB limit",
    )
    .optional(),
});
export type CreateEndUserTokenInput = z.input<typeof CreateEndUserTokenSchema>;
export type CreateEndUserTokenInputDto = z.infer<typeof CreateEndUserTokenSchema>;
