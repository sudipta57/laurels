import { z } from "zod";
import { DEFAULT_ACCENT } from "./brand.ts";
import { isDiscordWebhook, isSlackWebhook } from "./notify.ts";

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(["app", "api", "admin", "new", "w", "c", "widget", "login", "static"]);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SLUG_RE, "Use 3–40 lowercase letters, numbers or dashes")
  .refine((s) => !RESERVED.has(s), "That name is reserved");

export const wallSettingsSchema = z.object({
  layout: z.enum(["grid", "carousel", "single"]).default("grid"),
  theme: z.enum(["light", "dark"]).default("light"),
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_ACCENT),
  showRating: z.boolean().default(true),
  onlyFavourites: z.boolean().default(false),
});
export type WallSettings = z.infer<typeof wallSettingsSchema>;

export const formSettingsSchema = z.object({
  heading: z.string().trim().max(120).default("Share your experience"),
  prompt: z
    .string()
    .trim()
    .max(500)
    .default("What did you like most? How did it help you?"),
  askRating: z.boolean().default(true),
  askVideo: z.boolean().default(true),
  thankYou: z.string().trim().max(300).default("Thank you! Your words mean a lot."),
});
export type FormSettings = z.infer<typeof formSettingsSchema>;

const webhook = (check: (u: string) => boolean, message: string) =>
  z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || check(v), message)
    .default("");

export const alertSettingsSchema = z.object({
  slackWebhookUrl: webhook(isSlackWebhook, "That isn't a Slack incoming webhook URL (https://hooks.slack.com/services/…)"),
  discordWebhookUrl: webhook(isDiscordWebhook, "That isn't a Discord webhook URL (https://discord.com/api/webhooks/…)"),
});
export type AlertSettings = z.infer<typeof alertSettingsSchema>;

/** "Ask for a testimonial" emails after a sale (Stripe). */
export const salesSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  /** Days after the purchase before the first email. */
  delayDays: z.number().int().min(0).max(60).default(7),
  reminder: z.boolean().default(true),
  /** Days after the first email before the single reminder. */
  reminderDays: z.number().int().min(1).max(30).default(5),
  subject: z.string().trim().min(1).max(120).default("Quick favour? 🙏"),
  message: z
    .string()
    .trim()
    .min(1)
    .max(1500)
    .default("Thanks for your purchase! If it's been useful, would you share a few words about it? It takes a minute and helps us a lot."),
  /** Sender name shown in the inbox (the address comes from the server or your own Resend key). */
  fromName: z.string().trim().max(80).default(""),
});
export type SalesSettings = z.infer<typeof salesSettingsSchema>;

export const projectSettingsSchema = z.object({
  wall: wallSettingsSchema.default(wallSettingsSchema.parse({})),
  form: formSettingsSchema.default(formSettingsSchema.parse({})),
  alerts: alertSettingsSchema.default(alertSettingsSchema.parse({})),
  sales: salesSettingsSchema.default(salesSettingsSchema.parse({})),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export const defaultProjectSettings = (): ProjectSettings => projectSettingsSchema.parse({});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
});

/** Changes to some settings: only the fields sent are replaced, then the whole result is checked. */
const settingsPatch = z.record(z.string(), z.unknown()).optional();
export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  settings: z
    .object({ wall: settingsPatch, form: settingsPatch, alerts: settingsPatch, sales: settingsPatch })
    .optional(),
});

/** Secrets are set separately and never sent back to the browser. Empty string removes. */
export const salesSecretsSchema = z.object({
  stripeWebhookSecret: z
    .string()
    .trim()
    .refine((v) => v === "" || /^whsec_[A-Za-z0-9+/=_-]{10,200}$/.test(v), "Stripe signing secrets start with whsec_")
    .optional(),
  resendApiKey: z
    .string()
    .trim()
    .refine((v) => v === "" || /^re_[A-Za-z0-9_-]{10,200}$/.test(v), "Resend API keys start with re_")
    .optional(),
  /** Required with your own Resend key: an address on a domain you verified in Resend. */
  emailFrom: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter an email address like hello@your-domain.com")
    .optional(),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** What a customer sends from the collection page. */
export const submissionSchema = z.object({
  authorName: z.string().trim().min(1, "Please add your name").max(80),
  authorEmail: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.email("That email doesn't look right").optional()),
  authorRole: optionalText(80),
  authorCompany: optionalText(80),
  text: z.string().trim().min(3, "Please write a few words").max(2000),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  videoUrl: optionalText(300),
  consent: z.literal(true, { error: "Please allow us to share your testimonial" }),
});
export type Submission = z.infer<typeof submissionSchema>;

export const testimonialStatusSchema = z.enum(["pending", "approved", "hidden"]);
export type TestimonialStatus = z.infer<typeof testimonialStatusSchema>;

export const updateTestimonialSchema = z.object({
  status: testimonialStatusSchema.optional(),
  favourite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});

/** A testimonial as it may be shown publicly (no email). */
export interface PublicTestimonial {
  id: string;
  authorName: string;
  authorRole: string | null;
  authorCompany: string | null;
  authorAvatarUrl: string | null;
  text: string;
  rating: number | null;
  videoUrl: string | null;
  sourceUrl: string | null;
  favourite: boolean;
  createdAt: string;
}

/* ---------- Imports ---------- */

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Must be an https link");

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(httpsUrl.optional());

/** One imported testimonial (from CSV, a link or the browser extension). */
export const importRowSchema = z.object({
  authorName: z.string().trim().min(1).max(80),
  authorEmail: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.email().optional())
    .catch(undefined),
  authorRole: optionalText(80),
  authorCompany: optionalText(80),
  authorAvatarUrl: optionalUrl.catch(undefined),
  text: z.string().trim().min(1).max(5000),
  rating: z.coerce.number().min(1).max(5).transform(Math.round).optional().catch(undefined),
  videoUrl: optionalUrl.catch(undefined),
  sourceUrl: optionalUrl.catch(undefined),
  createdAt: z
    .string()
    .optional()
    .transform((v) => {
      if (!v) return undefined;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86_400_000 ? undefined : d.toISOString();
    }),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importStatusSchema = z.enum(["approved", "pending"]).default("approved");

export const importRowsSchema = z.object({
  status: importStatusSchema,
  rows: z.array(z.unknown()).min(1).max(1000),
});

export const importLinkSchema = z.object({
  url: httpsUrl,
  status: importStatusSchema,
  /** Where the import came from, shown in the inbox. */
  via: z.enum(["dashboard", "extension"]).default("dashboard"),
  /** Needed for sites we can't read automatically (LinkedIn, Product Hunt, others). */
  text: optionalText(5000),
  authorName: optionalText(80),
  authorRole: optionalText(80),
  authorCompany: optionalText(80),
});

export const createKeySchema = z.object({
  name: z.string().trim().min(1, "Give the key a name").max(60),
});
