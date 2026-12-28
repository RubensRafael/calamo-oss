import { z } from "zod";
import { SNAKE_CASE_PATTERN } from "../../helpers/patterns";

export const CreateScopeGroupSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z
    .string()
    .regex(
      SNAKE_CASE_PATTERN,
      "Must be snake_case (e.g. read_only): start with a lowercase letter, then only lowercase letters, digits and underscores",
    ),
  /** IDs of allowed ActionDefinitions. Stale IDs (deleted actions) are silently ignored. */
  actionIds: z.array(z.string().min(1)).default([]),
});
export type CreateScopeGroupInput = z.input<typeof CreateScopeGroupSchema>;
export type CreateScopeGroupDto = z.infer<typeof CreateScopeGroupSchema>;

export const UpdateScopeGroupSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  actionIds: z.array(z.string().min(1)).optional(),
});
export type UpdateScopeGroupDto = z.infer<typeof UpdateScopeGroupSchema>;
