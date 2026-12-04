// Upload shapes and limits (PRD 2.4): avatar and org logo are PNG, JPEG or WebP, at most 2 MB.
import { z } from "zod";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const SignUploadInput = z
  .object({
    contentType: z.string(),
    size: z.number().int().positive(),
  })
  .meta({ id: "SignUploadInput" });
export type SignUploadInput = z.infer<typeof SignUploadInput>;

export const SignUploadResult = z
  .object({ uploadUrl: z.string(), contentType: z.string() })
  .meta({ id: "SignUploadResult" });
export type SignUploadResult = z.infer<typeof SignUploadResult>;

export const SaveUploadResult = z.object({ url: z.string() }).meta({ id: "SaveUploadResult" });
export type SaveUploadResult = z.infer<typeof SaveUploadResult>;
