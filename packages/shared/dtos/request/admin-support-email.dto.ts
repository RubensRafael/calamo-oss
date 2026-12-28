import { z } from "zod";

export const AdminReplySchema = z.object({
  bodyContent: z.string().min(1),
});

export type AdminReplyDto = z.infer<typeof AdminReplySchema>;
