import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { testimonial, type Database } from "@laurels/db";
import { parseVideoUrl, submissionSchema } from "@laurels/shared";
import { sendAlerts } from "../alerts.ts";
import type { Config } from "../config.ts";
import { findProjectBySlug, loadWall, projectSettings } from "../data.ts";
import { createRateLimiter } from "../ratelimit.ts";
import { CollectPage, NotFoundPage, ThanksPage, type FormErrors, type FormValues } from "../views/collect.tsx";
import { HomePage } from "../views/home.tsx";
import { EmbedPage, WallPage } from "../views/wall.tsx";

export interface PublicDeps {
  clientIp: (c: Context) => string;
  /** Keeps background work alive after the response (Workers: executionCtx.waitUntil). */
  waitUntil: (c: Context, work: Promise<unknown>) => void;
}

const FIELDS = ["authorName", "authorEmail", "authorRole", "authorCompany", "text", "rating", "videoUrl", "consent"] as const;

export function publicRoutes(db: Database, config: Config, deps: PublicDeps) {
  const app = new Hono();
  const allowSubmit = createRateLimiter(5, 10 * 60 * 1000);

  app.get("/", (c) => c.html(<HomePage />));

  /* ---------- Collection link ---------- */

  app.get("/c/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    return c.html(<CollectPage name={p.name} slug={p.slug} form={s.form} accent={s.wall.accent} />);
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
      c.html(<CollectPage name={p.name} slug={p.slug} form={s.form} accent={s.wall.accent} values={values} errors={errors} />, status);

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
    if (!parsed.success || Object.keys(errors).length) return page(errors, 400);

    const { consent: _consent, ...data } = parsed.data;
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

  app.get("/c/:slug/thanks", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    return c.html(<ThanksPage name={p.name} slug={p.slug} message={s.form.thankYou} accent={s.wall.accent} />);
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
