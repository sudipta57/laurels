import { z } from "zod";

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
    .default("#b7791f"),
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

export const projectSettingsSchema = z.object({
  wall: wallSettingsSchema.default(wallSettingsSchema.parse({})),
  form: formSettingsSchema.default(formSettingsSchema.parse({})),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export const defaultProjectSettings = (): ProjectSettings => projectSettingsSchema.parse({});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  settings: z
    .object({
      wall: wallSettingsSchema.partial().optional(),
      form: formSettingsSchema.partial().optional(),
    })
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
