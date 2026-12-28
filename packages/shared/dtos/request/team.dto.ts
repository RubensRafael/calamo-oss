import { z } from "zod";

export const CreateTeamDtoSchema = z.object({
  name: z.string().min(1, "Team name is required"),
  // Reserved-slug validation runs in the service (not here) — see TeamsService.
  slug: z
    .string()
    .min(1, "Team slug is required")
    .regex(/^[a-z0-9-]+$/, {
      message: "Slug must contain only lowercase letters, numbers, and hyphens",
    }),
  plan: z.enum(["BASE", "PRO"]),
});

export const UpdateTeamDtoSchema = z.object({
  name: z.string().min(1, "Team name is required").optional(),
});

export type CreateTeamDto = z.infer<typeof CreateTeamDtoSchema>;
export type UpdateTeamDto = z.infer<typeof UpdateTeamDtoSchema>;
