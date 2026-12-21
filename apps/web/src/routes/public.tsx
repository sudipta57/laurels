import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { scheduledEmail, testimonial, type Database } from "@laurels/db";
import { and, eq } from "drizzle-orm";
import { parseVideoUrl, ratingSummary, renderReadmeSvg, submissionSchema, UPLOAD_LIMITS, uploadKeyPattern, type UploadKind } from "@laurels/shared";
import { z } from "zod";
import { sendAlerts } from "../alerts.ts";
import type { Config } from "../config.ts";
import { findProjectBySlug, loadWall, projectSettings } from "../data.ts";
import { createRateLimiter } from "../ratelimit.ts";
import type { Storage } from "../storage.ts";
import { CollectPage, NotFoundPage, ThanksPage, type FormErrors, type FormValues } from "../views/collect.tsx";
import { HomePage } from "../views/home.tsx";
import { EmbedPage, WallPage } from "../views/wall.tsx";

export interface PublicDeps {
  clientIp: (c: Context) => string;
  /** S3-compatible storage for photo and video uploads (optional). */
  storage?: Storage;
  /** Keeps background work alive after the response (Workers: executionCtx.waitUntil). */
  waitUntil: (c: Context, work: Promise<unknown>) => void;
}

const FIELDS = ["authorName", "authorEmail", "authorRole", "authorCompany", "text", "rating", "videoUrl", "consent", "videoKey", "photoKey"] as const;

const uploadRequestSchema = z.object({
  kind: z.enum(["photo", "video"]),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

export function publicRoutes(db: Database, config: Config, deps: PublicDeps) {
  const app = new Hono();
  const allowSubmit = createRateLimiter(5, 10 * 60 * 1000);
  const allowUpload = createRateLimiter(10, 10 * 60 * 1000);
  const storage = deps.storage;
  const uploadsFor = (askVideo: boolean) => ({ photo: Boolean(storage), video: Boolean(storage) && askVideo });

  /** Checks an uploaded file really exists, belongs to this project, and fits the limits. */
  async function verifiedUpload(projectId: string, kind: UploadKind, key: string | undefined): Promise<string | null | "invalid"> {
    if (!key) return null;
    if (!storage || !uploadKeyPattern(projectId, kind).test(key)) return "invalid";
    const meta = await storage.head(key).catch(() => null);
    const limits = UPLOAD_LIMITS[kind];
    if (!meta || meta.size > limits.maxBytes || !(meta.contentType in limits.types)) return "invalid";
    return storage.publicUrl(key);
  }

  app.get("/", (c) => c.html(<HomePage />));

  /* ---------- Collection link ---------- */

  app.get("/c/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    // Links in sale emails carry an opaque id (?r=…) so we can fill in the buyer's name and email.
    const values: FormValues = {};
    const r = c.req.query("r");
    if (r && /^[0-9a-f-]{36}$/.test(r)) {
      const sent = await db
        .select({ toEmail: scheduledEmail.toEmail, toName: scheduledEmail.toName })
        .from(scheduledEmail)
        .where(and(eq(scheduledEmail.id, r), eq(scheduledEmail.projectId, p.id)))
        .get();
      if (sent) {
        values.authorEmail = sent.toEmail;
        if (sent.toName) values.authorName = sent.toName;
      }
    }
    return c.html(<CollectPage name={p.name} slug={p.slug} form={s.form} accent={s.wall.accent} values={values} uploads={uploadsFor(s.form.askVideo)} />);
  });

  app.post("/c/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);

    const body = await c.req.parseBody();
    const values: FormValues = {};
    for (const k of FIELDS) if (typeof body[k] === "string") values[k] = body[k];

    // Bots fill hidden fields. Pretend it worked.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return c.redirect(`/c/${p.slug}/thanks`, 303);
    }

    const page = (errors: FormErrors, status: 400 | 429) =>
      c.html(
        <CollectPage name={p.name} slug={p.slug} form={s.form} accent={s.wall.accent} values={values} errors={errors} uploads={uploadsFor(s.form.askVideo)} />,
        status,
      );

    if (!allowSubmit(`${deps.clientIp(c)}:${p.id}`)) {
      return page({ text: "Too many submissions from your network. Please try again in a few minutes." }, 429);
    }

    const parsed = submissionSchema.safeParse({
      ...values,
      rating: s.form.askRating && values.rating ? values.rating : undefined,
      videoUrl: s.form.askVideo ? values.videoUrl : undefined,
      consent: values.consent === "true",
    });
    const errors: FormErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "text");
        errors[key] ??= issue.message;
      }
    } else if (parsed.data.videoUrl && !parseVideoUrl(parsed.data.videoUrl)) {
      errors.videoUrl = "Please use a YouTube or Loom link";
    }
    const recorded = await verifiedUpload(p.id, "video", s.form.askVideo ? values.videoKey : undefined);
    const photo = await verifiedUpload(p.id, "photo", values.photoKey);
    if (recorded === "invalid") {
      errors.videoUrl = "Your video didn't finish uploading. Please record it again.";
      delete values.videoKey;
    }
    if (photo === "invalid") {
      errors.authorName ??= "Your photo didn't finish uploading. Please choose it again.";
      delete values.photoKey;
    }
    if (!parsed.success || Object.keys(errors).length) return page(errors, 400);

    const { consent: _consent, ...fields } = parsed.data;
    const data = {
      ...fields,
      // A recorded video wins over a pasted link.
      videoUrl: recorded ?? fields.videoUrl,
      authorAvatarUrl: photo ?? undefined,
    };
    await db
      .insert(testimonial)
      .values({ id: crypto.randomUUID(), projectId: p.id, source: "form", ...data })
      .run();

    if (s.alerts.slackWebhookUrl || s.alerts.discordWebhookUrl) {
      deps.waitUntil(
        c,
        sendAlerts(s.alerts, {
          projectName: p.name,
          authorName: data.authorName,
          authorRole: data.authorRole,
          authorCompany: data.authorCompany,
          text: data.text,
          rating: data.rating,
          inboxUrl: `${config.publicUrl}/app/p/${p.id}/inbox`,
        }),
      );
    }
    return c.redirect(`/c/${p.slug}/thanks`, 303);
  });

  /** A one-time signed link the browser uploads a photo or recorded video to. */
  app.post("/c/:slug/uploads", async (c) => {
    if (!storage) return c.json({ error: "Uploads aren't enabled on this server." }, 404);
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.json({ error: "Not found" }, 404);
    const parsed = uploadRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Invalid upload request" }, 400);
    const { kind, contentType, size } = parsed.data;
    const limits = UPLOAD_LIMITS[kind];
    const ext = limits.types[contentType];
    if (!ext) return c.json({ error: "That file type isn't supported." }, 400);
    if (size > limits.maxBytes) return c.json({ error: `That file is too big (max ${Math.round(limits.maxBytes / 1024 / 1024)} MB).` }, 400);
    if (kind === "video" && !projectSettings(p).form.askVideo) return c.json({ error: "Videos are turned off for this form." }, 400);
    if (!allowUpload(`${deps.clientIp(c)}:${p.id}`)) return c.json({ error: "Too many uploads. Please try again in a few minutes." }, 429);

    const key = `${p.id}/${kind}/${crypto.randomUUID()}.${ext}`;
    return c.json({ key, uploadUrl: await storage.presignPut(key, contentType, size) });
  });

  app.get("/c/:slug/thanks", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    return c.html(<ThanksPage name={p.name} slug={p.slug} message={s.form.thankYou} accent={s.wall.accent} wallUrl={`${config.publicUrl}/w/${p.slug}`} />);
  });

  /* ---------- Walls ---------- */

  app.get("/w/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const wall = await loadWall(db, p, config.badge);
    const first = wall.testimonials[0]?.text ?? `Testimonials for ${p.name}.`;
    const description = first.length > 155 ? `${first.slice(0, 152)}…` : first;
    c.header("Cache-Control", "public, max-age=60");
    return c.html(
      <WallPage
        name={p.name}
        slug={p.slug}
        url={`${config.publicUrl}/w/${p.slug}`}
        description={description}
        html={wall.html}
        css={wall.css}
        accent={wall.settings.wall.accent}
        summary={ratingSummary(wall.testimonials)}
      />,
    );
  });

  app.get("/w/:slug/embed", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const wall = await loadWall(db, p, config.badge);
    c.header("Cache-Control", "public, max-age=60");
    return c.html(<EmbedPage name={p.name} html={wall.html} css={wall.css} />);
  });

  /** An image for GitHub READMEs: ![What people say](…/w/slug/readme.svg) */
  app.get("/w/:slug/readme.svg", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.text("Not found", 404);
    const wall = await loadWall(db, p, config.badge);
    const count = Number(c.req.query("count") ?? 3) || 3;
    c.header("Content-Type", "image/svg+xml; charset=utf-8");
    c.header("Cache-Control", "public, max-age=3600");
    c.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    return c.body(renderReadmeSvg(wall.testimonials, { count, accent: wall.settings.wall.accent, badge: config.badge, name: p.name }));
  });

  /** Used by the embed widget, and open to anyone who wants the data (headless use). */
  app.use("/api/public/*", cors({ origin: "*", allowMethods: ["GET"] }));
  app.get("/api/public/walls/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.json({ error: "Not found" }, 404);
    const wall = await loadWall(db, p, config.badge);
    c.header("Cache-Control", "public, max-age=60");
    return c.json({
      name: p.name,
      slug: p.slug,
      url: `${config.publicUrl}/w/${p.slug}`,
      settings: wall.settings.wall,
      testimonials: wall.testimonials,
      html: wall.html,
      css: wall.css,
    });
  });

  return app;
}
