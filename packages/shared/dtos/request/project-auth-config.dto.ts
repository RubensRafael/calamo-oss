import { z } from "zod";

const imageUrl = z
  .url()
  .refine((url) => url.startsWith("https://"), "Must be an https:// URL")
  .refine(
    (url) => /\.(jpe?g|png|svg|webp|ico)(\?.*)?$/i.test(url),
    "Must point to an image file (.jpg, .png, .svg, .webp, .ico)",
  );

export const UpsertProjectAuthConfigSchema = z.object({
  logoUrl: imageUrl.nullable().optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Must be a 6-digit hex color (e.g. #05df72)")
    .nullable()
    .optional(),
  instructionText: z.string().max(500).nullable().optional(),
});

export type UpsertProjectAuthConfigDto = z.infer<
  typeof UpsertProjectAuthConfigSchema
>;
