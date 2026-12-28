import { z } from "zod";

export const RunLogQuerySchema = z.object({
  actionId: z.string().optional(),
  status: z.enum(["success", "consumer_error", "internal_error"]).optional(),
  source: z
    .enum(["DASHBOARD", "API", "END_USER", "MCP", "INTERNAL"])
    .optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type RunLogQueryDto = z.infer<typeof RunLogQuerySchema>;
