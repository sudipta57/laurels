import { z } from "zod";
import { DEFAULT_ACCENT } from "./brand.ts";
import { askSettingsSchema } from "./ask.ts";
import { setupSettingsSchema } from "./setup.ts";
import { isDiscordWebhook, isSlackWebhook } from "./notify.ts";

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(["app", "api", "admin", "new", "w", "c", "widget", "login", "static"]);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SLUG_RE, "Use 3–40 lowercase letters, numbers or dashes")
  .refine((s) => !RESERVED.has(s), "That name is reserved");

const tagSchema = z.string().trim().min(1).max(30);

/**
 * Templates for walls and widgets. "grid" is the masonry wall; badge, avatars
 * and logos are small summaries; toast floats in a corner of the page.
 */
export const WALL_LAYOUTS = ["grid", "carousel", "single", "marquee", "hero", "list", "quotes", "badge", "avatars", "logos", "toast"] as const;
export type WallLayout = (typeof WALL_LAYOUTS)[number];

export const wallSettingsSchema = z.object({
  layout: z.enum(WALL_LAYOUTS).default("grid"),
  theme: z.enum(["light", "dark"]).default("light"),
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_ACCENT),
  showRating: z.boolean().default(true),
  onlyFavourites: z.boolean().default(false),
  /** Words for the rating badge, avatar strip and company logos. "{count}" becomes the number of testimonials. Empty uses the default. */
  caption: z.string().trim().max(80).default(""),
  /** A small X, LinkedIn, G2… icon that links to where the testimonial was first posted. */
  showSource: z.boolean().default(true),
  /** Phrases marked in the inbox stand out in the accent colour. */
  showHighlights: z.boolean().default(true),
  /**
   * Use the person's Gravatar photo when they didn't add one. Off by default: it puts
   * a hash of their email in the page and makes visitors load images from Gravatar.
   */
  gravatar: z.boolean().default(false),
  /** auto: every approved testimonial that matches the filters, new ones included. manual: only those picked, in that order. */
  pick: z.enum(["auto", "manual"]).default("auto"),
  /** auto: only testimonials with at least one of these tags (empty: any). */
  tags: z.array(tagSchema).max(10).default([]),
  /** auto: only testimonials from these forms ("main" is the project's main form; empty: any). */
  forms: z.array(z.string().regex(/^[a-z0-9]{1,16}$/)).max(11).default([]),
  /** auto: hide testimonials rated below this (unrated ones stay). 0 shows all. */
  minRating: z.number().int().min(0).max(5).default(0),
  /** auto: text only, video only, or both. */
  media: z.enum(["all", "text", "video"]).default("all"),
  /** manual: the picked testimonials, in order. */
  ids: z.array(z.string().min(1).max(64)).max(100).default([]),
  /** Show at most this many. 0: no limit. */
  limit: z.number().int().min(0).max(100).default(0),
});
export type WallSettings = z.infer<typeof wallSettingsSchema>;

/** An extra widget: its own template, look and choice of testimonials. The project's wall is the first one. */
export const widgetSchema = wallSettingsSchema.extend({
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  name: z.string().trim().min(1, "Give the widget a name").max(60),
});
export type Widget = z.infer<typeof widgetSchema>;

/** An extra question after the main one. Its answer is shown in the inbox, not on the wall. */
export const formQuestionSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  prompt: z.string().trim().min(1).max(200),
  tip: z.string().trim().max(300).default(""),
  required: z.boolean().default(false),
});
export type FormQuestion = z.infer<typeof formQuestionSchema>;

export const formSettingsSchema = z.object({
  heading: z.string().trim().max(120).default("Share your experience"),
  prompt: z
    .string()
    .trim()
    .max(500)
    .default("What did you like most? How did it help you?"),
  /** Shown under the main question to help people write something useful. Empty hides it. */
  tip: z.string().trim().max(300).default("Name one thing you couldn't do before, or a result you can point to. Short is fine."),
  askRating: z.boolean().default(true),
  askVideo: z.boolean().default(true),
  thankYou: z.string().trim().max(300).default("Thank you! Your words mean a lot."),
  /** An optional first page that says who is asking and why. */
  welcome: z
    .object({
      enabled: z.boolean().default(false),
      title: z.string().trim().max(120).default("Got two minutes?"),
      message: z.string().trim().max(600).default("Your words help other people decide if we're right for them. This takes about two minutes."),
    })
    .default({ enabled: false, title: "Got two minutes?", message: "Your words help other people decide if we're right for them. This takes about two minutes." }),
  questions: z.array(formQuestionSchema).max(5).default([]),
  /** Low ratings go to a private feedback page instead of the testimonial question. */
  privateFeedback: z
    .object({
      enabled: z.boolean().default(true),
      /** Ratings at or below this go private. */
      below: z.number().int().min(1).max(4).default(3),
      title: z.string().trim().max(120).default("Sorry it wasn't great"),
      message: z.string().trim().max(500).default("What could we do better? This goes privately to the team, never onto the wall."),
    })
    .default({ enabled: true, below: 3, title: "Sorry it wasn't great", message: "What could we do better? This goes privately to the team, never onto the wall." }),
  /** Optional "about you" fields. */
  fields: z
    .object({
      role: z.boolean().default(true),
      company: z.boolean().default(true),
      photo: z.boolean().default(true),
      website: z.boolean().default(false),
      x: z.boolean().default(false),
      linkedin: z.boolean().default(false),
    })
    .default({ role: true, company: true, photo: true, website: false, x: false, linkedin: false }),
  /** simple: one "you may share this" box. choice: public with name, public without name, or private. */
  consent: z.enum(["simple", "choice"]).default("simple"),
  autoApprove: z.boolean().default(false),
  autoTags: z.array(tagSchema).max(5).default([]),
  /** Stop taking new submissions. */
  paused: z.boolean().default(false),
  /** Email the customer a thank-you when they leave an email address. */
  confirmationEmail: z.boolean().default(false),
  /**
   * A thank-you for everyone who answers, private feedback included: rewarding only good
   * reviews isn't allowed. Testimonials given for it are labelled wherever they're shown.
   */
  reward: z
    .object({
      enabled: z.boolean().default(false),
      /** What they get, in a few words. */
      message: z.string().trim().max(200).default("20% off your next order, as a thank-you."),
      /** A coupon code to show with it. Empty when the message says it all. */
      code: z.string().trim().max(60).default(""),
      /** On the thank-you page, in an email (when they leave their address), or both. */
      delivery: z.enum(["page", "email", "both"]).default("page"),
    })
    .default({ enabled: false, message: "20% off your next order, as a thank-you.", code: "", delivery: "page" }),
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

const RESERVED_FORM_SLUGS = new Set(["thanks", "uploads"]);

/** A second (third…) collection form, at /c/<project>/<slug>. */
export const extraFormSchema = formSettingsSchema.extend({
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  name: z.string().trim().min(1, "Give the form a name").max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/, "Use lowercase letters, numbers or dashes for the form's link")
    .refine((s) => !RESERVED_FORM_SLUGS.has(s), "That link name is reserved"),
});
export type ExtraForm = z.infer<typeof extraFormSchema>;

/** App categories Google accepts for software rich results. */
export const SOFTWARE_CATEGORIES = [
  "BusinessApplication",
  "DeveloperApplication",
  "DesignApplication",
  "EducationalApplication",
  "FinanceApplication",
  "HealthApplication",
  "LifestyleApplication",
  "CommunicationApplication",
  "MultimediaApplication",
  "SecurityApplication",
  "UtilitiesApplication",
  "GameApplication",
  "EntertainmentApplication",
  "ShoppingApplication",
  "TravelApplication",
  "SportsApplication",
  "SocialNetworkingApplication",
  "BrowserApplication",
  "HomeApplication",
  "ReferenceApplication",
] as const;

/**
 * Star ratings in Google results (JSON-LD on the wall page). Google shows them for a
 * product or an app, not for a company or local business that collects its own reviews.
 */
export const richResultsSchema = z.object({
  /** off, or what the testimonials are about. */
  type: z.enum(["off", "product", "software"]).default("off"),
  /** The name people search for. Empty: the project's name. */
  name: z.string().trim().max(120).default(""),
  /** software: the cheapest plan's price; 0 when there's a free plan. */
  price: z.number().min(0).max(1_000_000).default(0),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, like USD").default("USD"),
  category: z.enum(SOFTWARE_CATEGORIES).default("BusinessApplication"),
  /** software: where it runs, for example "Web" or "Windows, macOS". */
  os: z.string().trim().max(60).default("Web"),
});
export type RichResultsSettings = z.infer<typeof richResultsSchema>;

/** Limits per project. The home page quotes them, so it can't promise more than people get. */
export const PROJECT_LIMITS = { extraForms: 10, widgets: 20, members: 25 } as const;

export const projectSettingsSchema = z.object({
  wall: wallSettingsSchema.default(wallSettingsSchema.parse({})),
  form: formSettingsSchema.default(formSettingsSchema.parse({})),
  forms: z
    .array(extraFormSchema)
    .max(PROJECT_LIMITS.extraForms)
    .default([])
    .refine((fs) => new Set(fs.map((f) => f.slug)).size === fs.length, "Two forms can't share a link")
    .refine((fs) => new Set(fs.map((f) => f.id)).size === fs.length, "Duplicate form id"),
  widgets: z
    .array(widgetSchema)
    .max(PROJECT_LIMITS.widgets)
    .default([])
    .refine((ws) => new Set(ws.map((w) => w.id)).size === ws.length, "Duplicate widget id"),
  alerts: alertSettingsSchema.default(alertSettingsSchema.parse({})),
  sales: salesSettingsSchema.default(salesSettingsSchema.parse({})),
  richResults: richResultsSchema.default(richResultsSchema.parse({})),
  /** The last "ask by email" message, to start the next one from. */
  ask: askSettingsSchema.default(askSettingsSchema.parse({})),
  /** The "Get started" guide: hidden or not, and steps ticked by hand. */
  setup: setupSettingsSchema.default(setupSettingsSchema.parse({})),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export const defaultProjectSettings = (): ProjectSettings => projectSettingsSchema.parse({});

/** Whether the main form differs from the one every project starts with, or there's a second form. */
export function formChanged(settings: Pick<ProjectSettings, "form" | "forms">): boolean {
  return settings.forms.length > 0 || JSON.stringify(settings.form) !== JSON.stringify(formSettingsSchema.parse({}));
}

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
});

/** Changes to some settings: only the fields sent are replaced, then the whole result is checked. */
const settingsPatch = z.record(z.string(), z.unknown()).optional();
export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  settings: z
    .object({
      wall: settingsPatch,
      form: settingsPatch,
      alerts: settingsPatch,
      sales: settingsPatch,
      richResults: settingsPatch,
      ask: settingsPatch,
      setup: settingsPatch,
      forms: z.array(z.unknown()).optional(),
      widgets: z.array(z.unknown()).optional(),
    })
    .optional(),
});

/* ---------- Webhooks ---------- */

/** What webhooks can get: a new response (testimonial or private feedback), or a testimonial approved. */
export const WEBHOOK_EVENTS = ["testimonial.created", "testimonial.approved"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const webhookUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter the full address, starting with https://");

export const webhookInputSchema = z.object({
  url: webhookUrl,
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Pick at least one event").default([...WEBHOOK_EVENTS]),
});
export const webhookPatchSchema = z.object({
  url: webhookUrl.optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Pick at least one event").optional(),
  enabled: z.boolean().optional(),
});

/** The Stripe signing secret is set separately and never sent back to the browser. Empty string removes. */
export const salesSecretsSchema = z.object({
  stripeWebhookSecret: z
    .string()
    .trim()
    .refine((v) => v === "" || /^whsec_[A-Za-z0-9+/=_-]{10,200}$/.test(v), "Stripe signing secrets start with whsec_")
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
  /** With the "choice" consent: show the name, hide it, or keep it private. */
  share: z.enum(["public", "anonymous", "private"]).default("public"),
  authorWebsite: optionalText(200).pipe(z.url({ protocol: /^https?$/, error: "Please enter a full link, like https://example.com" }).optional()),
  authorX: optionalText(40).transform((v) => v?.replace(/^@/, "").replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "")).pipe(z.string().regex(/^[A-Za-z0-9_]{1,15}$/, "That doesn't look like an X username").optional()),
  authorLinkedin: optionalText(200).pipe(z.url({ protocol: /^https$/, hostname: /(^|\.)linkedin\.com$/, error: "Please paste your LinkedIn profile link" }).optional()),
});
export type Submission = z.infer<typeof submissionSchema>;

export const testimonialStatusSchema = z.enum(["pending", "approved", "hidden"]);
export type TestimonialStatus = z.infer<typeof testimonialStatusSchema>;

export const updateTestimonialSchema = z.object({
  status: testimonialStatusSchema.optional(),
  favourite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  /** Words from the text to make stand out. The server checks they are in the text. */
  highlights: z.array(z.string().min(1).max(300)).max(5).optional(),
  /** Mark that the person got a reward for it (for testimonials collected elsewhere). */
  rewarded: z.boolean().optional(),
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
  /** Phrases the owner marked in the text. */
  highlights?: string[];
  /** The person's Gravatar, when the wall uses it and they added no photo. Shows blank if they have none. */
  gravatarUrl?: string | null;
  /** Given for a reward (a coupon or gift). Walls say so wherever it's shown. */
  rewarded?: boolean;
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
  /** "launch, pricing" or "launch;pricing". */
  tags: z
    .string()
    .optional()
    .transform((v) => {
      const tags = [...new Set((v ?? "").split(/[,;|]/).map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
      return tags.length ? tags : undefined;
    })
    .catch(undefined)
    .optional(),
  /** Whether the person agreed to be shown publicly. Only a clear "no" counts as no. */
  consent: z
    .string()
    .optional()
    .transform((v) => {
      const s = (v ?? "").trim().toLowerCase();
      if (/^(false|no|n|0|denied|declined|revoked|not given)$/.test(s)) return false;
      if (/^(true|yes|y|1|given|granted)$/.test(s)) return true;
      return undefined;
    })
    .catch(undefined)
    .optional(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importStatusSchema = z.enum(["approved", "pending"]).default("approved");

export const importRowsSchema = z.object({
  status: importStatusSchema,
  rows: z.array(z.unknown()).min(1).max(1000),
  /** Where the rows came from: a file (the default) or someone's AI app through the MCP server. */
  source: z.enum(["csv", "mcp", "googleplay"]).default("csv"),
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
  /** The stars they gave on the review site, if any. */
  rating: z.coerce.number().int().min(1).max(5).optional(),
  /** When they wrote it (YYYY-MM-DD or a full date); never in the future. */
  date: optionalText(40).refine((v) => v === undefined || (!Number.isNaN(Date.parse(v)) && Date.parse(v) <= Date.now() + 86_400_000), "That date doesn't look right"),
});

export const createKeySchema = z.object({
  name: z.string().trim().min(1, "Give the key a name").max(60),
});

/** Your own app's App Store reviews, read with your App Store Connect API key (used once, never stored). */
export const importAppStoreSchema = z.object({
  /** The app's App Store link or Apple ID. */
  app: z.string().trim().min(1, "Paste your app's App Store link or Apple ID").max(300),
  issuerId: optionalText(64),
  keyId: z.string().trim().regex(/^[A-Z0-9]{8,16}$/, "The key ID is the 10 letters and numbers next to the key in App Store Connect"),
  privateKey: z.string().trim().min(100, "Paste the whole .p8 file").max(4000),
  status: importStatusSchema,
  /** Leave out reviews below this many stars. */
  minRating: z.coerce.number().int().min(1).max(5).default(4),
});
