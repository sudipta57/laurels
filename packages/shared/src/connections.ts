import { z } from "zod";

/** The address of a service, without a trailing slash. Which hosts are allowed is checked on the server. */
const address = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      return ["https:", "http:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, "Enter the full address, starting with https://")
  .transform((v) => v.replace(/\/+$/, ""));

/** Empty or missing: keep the secret already saved. */
const keptSecret = (max = 200) => z.string().trim().max(max).optional().transform((v) => v || undefined);
/** Empty or missing: keep the saved access key ID (needed again only with a new secret). */
const keptKeyId = (ok: (v: string) => boolean, message: string) => keptSecret().refine((v) => v === undefined || ok(v), message);

/** Your own S3-compatible bucket (Cloudflare R2, Amazon S3, Backblaze B2…) for photo and video uploads. */
export const storageConnectionSchema = z.object({
  endpoint: address,
  bucket: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "Bucket names use lowercase letters, numbers, dots and dashes"),
  region: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Use the region's code, like auto (Cloudflare R2) or eu-west-1")
    .default("auto"),
  accessKeyId: keptKeyId((v) => v.length >= 8, "Paste the whole access key ID"),
  secretAccessKey: keptSecret(),
  publicUrl: address,
});
export type StorageConnectionInput = z.infer<typeof storageConnectionSchema>;

const fromAddress = z
  .string()
  .trim()
  .max(200)
  .refine((v) => z.email().safeParse(v).success, "Enter an email address like hello@your-domain.com");

/** Your own email sender, used for sale emails, Ask by email and team invites. */
export const emailConnectionSchema = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("resend"),
    from: fromAddress,
    apiKey: keptSecret().refine((v) => v === undefined || /^re_[A-Za-z0-9_-]{10,200}$/.test(v), "Resend API keys start with re_"),
  }),
  z.object({
    provider: z.literal("ses"),
    from: fromAddress,
    region: z.string().trim().regex(/^[a-z]{2}(-[a-z]+)+-\d$/, "Use the region's code, like eu-west-1"),
    accessKeyId: keptKeyId((v) => /^[A-Z0-9]{16,128}$/.test(v), "Paste the whole access key ID (capital letters and numbers)"),
    secretAccessKey: keptSecret(),
  }),
]);
export type EmailConnectionInput = z.infer<typeof emailConnectionSchema>;

/** Shows only the end of a key, so people can tell which one is saved. */
export function maskKey(key: string): string {
  return key.length <= 8 ? "••••" : `••••${key.slice(-4)}`;
}

/** The CORS rule a bucket needs so the collection form can upload to it straight from the browser. */
export function storageCorsRules(origin: string) {
  return [{ AllowedOrigins: [origin], AllowedMethods: ["PUT"], AllowedHeaders: ["Content-Type"], MaxAgeSeconds: 3600 }];
}
