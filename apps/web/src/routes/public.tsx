import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { project, scheduledEmail, testimonial, upload, type Database, type Project, type Testimonial } from "@laurels/db";
import { and, count as countRows, eq, gte, isNull } from "drizzle-orm";
import { type WebhookEvent, escapeHtml, jsonForScript, parseVideoUrl, ratingSummary, richResultsData, usesBrandFonts, widgetFontCss, type FormSettings, type ProjectSettings, renderReadmeSvg, submissionSchema, UPLOAD_LIMITS, uploadKeyPattern, type UploadKind } from "@laurels/shared";
import { z } from "zod";
import { sendAlerts } from "../alerts.ts";
import type { Config } from "../config.ts";
import { findProjectBySlug, formRatings, gravatarFor, loadTestimonial, loadWall, projectSettings, TESTIMONIAL_ID } from "../data.ts";
import { createRateLimiter } from "../ratelimit.ts";
import { bump, isCountable, SINGLE_TARGET, type CountKind } from "../stats.ts";
import { serverVideosUsed, storageFor } from "../connections.ts";
import type { SecretBox } from "../secrets.ts";
import type { Storage } from "../storage.ts";
import { CollectPage, NotFoundPage, PausedPage, ThanksPage, type FormErrors, type FormValues } from "../views/collect.tsx";
import { HomePage } from "../views/home.tsx";
import { PrivacyPage, TermsPage } from "../views/legal.tsx";
import { EmbedPage, TestimonialPage, WallPage } from "../views/wall.tsx";

export interface PublicDeps {
  clientIp: (c: Context) => string;
  /** The server's S3-compatible storage for photo and video uploads (optional; projects can connect their own). */
  storage?: Storage;
  /** For calls to projects' own storage buckets. */
  storageFetch?: typeof fetch;
  /** Keeps background work alive after the response (Workers: executionCtx.waitUntil). */
  waitUntil: (c: Context, work: Promise<unknown>) => void;
  /** For fetching Gravatar pictures; tests pass a fake. */
  gravatarFetch?: typeof fetch;
}

const FIELDS = new Set([
  "authorName", "authorEmail", "authorRole", "authorCompany", "authorWebsite", "authorX", "authorLinkedin",
  "text", "rating", "videoUrl", "consent", "share", "videoKey", "photoKey", "mode", "feedback", "fbName", "fbEmail",
]);

/** Private feedback: only the words are needed. */
const feedbackSchema = z.object({
  feedback: z.string({ error: "Please write a few words" }).trim().min(3, "Please write a few words").max(2000),
  fbName: z.string().trim().max(80).optional().transform((v) => v || undefined),
  fbEmail: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.email("That email doesn't look right").optional()),
});

/** The project's main form (no slug) or one of its extra forms. */
function pickForm(s: ProjectSettings, slug?: string): { form: FormSettings; id: string | null; slug: string | null } | null {
  if (!slug) return { form: s.form, id: null, slug: null };
  const extra = s.forms.find((f) => f.slug === slug.toLowerCase());
  return extra ? { form: extra, id: extra.id, slug: extra.slug } : null;
}

const uploadRequestSchema = z.object({
  kind: z.enum(["photo", "video"]),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

/** Upload links one project's forms may hand out per day: plenty for real answers, not a free file host. */
export const UPLOADS_PER_DAY = 100;

/** What people see at an address that doesn't exist. */
export const notFoundPage = (c: Context) => c.html(<NotFoundPage />, 404);

export function publicRoutes(
  db: Database,
  config: Config,
  deps: PublicDeps,
  /** Tells the project's webhooks about a testimonial event, in the background. */
  emit: (c: Context, type: WebhookEvent, t: Testimonial) => void = () => {},
  box?: SecretBox,
) {
  const app = new Hono();
  const allowSubmit = createRateLimiter(5, 10 * 60 * 1000);
  const allowUpload = createRateLimiter(10, 10 * 60 * 1000);

  /**
   * Where a project's uploads go (its own bucket, else the server's storage), and what the form may offer.
   * Videos in the server's storage are capped per account (VIDEO_UPLOAD_CAP); links are always fine.
   */
  async function uploadSetup(p: Project, askVideo: boolean) {
    const { storage, own } = box ? await storageFor(db, box, deps.storage, p.id, deps.storageFetch) : { storage: deps.storage, own: false };
    const videoRoom = own || !storage || !config.videoUploadCap || (await serverVideosUsed(db, storage, p.ownerId)) < config.videoUploadCap;
    return { storage, own, videoRoom, uploads: { photo: Boolean(storage), video: Boolean(storage) && askVideo && videoRoom } };
  }

  /**
   * Checks an uploaded file really exists, belongs to this project, fits the limits, and came from
   * a link this form handed out that no testimonial has used yet (so deleting one testimonial can't
   * delete a file another one shows).
   */
  async function verifiedUpload(storage: Storage | undefined, projectId: string, kind: UploadKind, key: string | undefined): Promise<string | null | "invalid"> {
    if (!key) return null;
    if (!storage || !uploadKeyPattern(projectId, kind).test(key)) return "invalid";
    const issued = await db.select({ usedAt: upload.usedAt }).from(upload).where(and(eq(upload.key, key), eq(upload.projectId, projectId))).get();
    if (!issued || issued.usedAt) return "invalid";
    const meta = await storage.head(key).catch(() => null);
    const limits = UPLOAD_LIMITS[kind];
    if (!meta || meta.size > limits.maxBytes || !(meta.contentType in limits.types)) return "invalid";
    return storage.publicUrl(key);
  }

  /** Counts a visit in the background, so a slow write never slows the page. Bots and previews don't count. */
  const count = (c: Context, projectId: string, kind: CountKind, target: string, evenBots = false) => {
    if (!evenBots && !isCountable(c)) return;
    deps.waitUntil(c, bump(db, projectId, kind, target).catch((err: unknown) => console.error("[laurels] count failed", err)));
  };

  app.get("/", (c) => c.html(<HomePage waitlist={config.waitlist} joined={c.req.query("joined") ?? null} publicUrl={config.publicUrl} videoUploadCap={config.videoUploadCap} legal={Boolean(config.operator)} />));

  const operator = config.operator;
  if (operator) {
    app.get("/privacy", (c) => c.html(<PrivacyPage operator={operator} publicUrl={config.publicUrl} config={config} />));
    app.get("/terms", (c) => c.html(<TermsPage operator={operator} publicUrl={config.publicUrl} config={config} />));
  }

  // Search engines may read public pages. People's walls aren't listed here: whether to promote one is up to its owner.
  app.get("/robots.txt", (c) => c.text(`User-agent: *\nDisallow: /app/\nDisallow: /api/\n\nSitemap: ${config.publicUrl}/sitemap.xml\n`));
  app.get("/sitemap.xml", (c) => {
    const urls = ["/", ...(operator ? ["/privacy", "/terms"] : [])].map((p) => `  <url><loc>${escapeHtml(config.publicUrl + p)}</loc></url>`);
    return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`, 200, { "Content-Type": "application/xml; charset=utf-8" });
  });

  /* ---------- Collection link ---------- */

  const showForm = async (c: Context, formSlug?: string) => {
    const p = await findProjectBySlug(db, c.req.param("slug")!);
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    const found = pickForm(s, formSlug);
    if (!found) return c.html(<NotFoundPage />, 404);
    const f = found.form;
    if (f.paused) return c.html(<PausedPage name={p.name} accent={s.wall.accent} />);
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
    count(c, p.id, "form_view", found.id ?? "main");
    const { uploads } = await uploadSetup(p, f.askVideo);
    return c.html(<CollectPage name={p.name} slug={p.slug} formSlug={found.slug} form={f} accent={s.wall.accent} values={values} uploads={uploads} />);
  };

  const submitForm = async (c: Context, formSlug?: string) => {
    const p = await findProjectBySlug(db, c.req.param("slug")!);
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    const found = pickForm(s, formSlug);
    if (!found) return c.html(<NotFoundPage />, 404);
    const f = found.form;
    /** rewardFor: the new testimonial, so the thank-you page can show the reward to this person only. */
    const thanks = (priv: boolean, rewardFor?: string) => {
      const q = new URLSearchParams();
      if (found.slug) q.set("form", found.slug);
      if (priv) q.set("private", "1");
      if (rewardFor && f.reward.enabled) q.set("r", rewardFor);
      const qs = q.toString();
      return c.redirect(`/c/${p.slug}/thanks${qs ? `?${qs}` : ""}`, 303);
    };
    if (f.paused) return c.html(<PausedPage name={p.name} accent={s.wall.accent} />, 403);

    const body = await c.req.parseBody();
    const values: FormValues = {};
    for (const [k, val] of Object.entries(body)) if (typeof val === "string" && (FIELDS.has(k) || k.startsWith("q_"))) values[k] = val;

    // Bots fill hidden fields. Pretend it worked.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return thanks(false);
    }

    const { storage, uploads } = await uploadSetup(p, f.askVideo);
    const page = (errors: FormErrors, status: 400 | 429) =>
      c.html(<CollectPage name={p.name} slug={p.slug} formSlug={found.slug} form={f} accent={s.wall.accent} values={values} errors={errors} uploads={uploads} />, status);

    if (!allowSubmit(`${deps.clientIp(c)}:${p.id}`)) {
      return page({ text: "Too many submissions from your network. Please try again in a few minutes." }, 429);
    }

    const rating = f.askRating && values.rating && /^[1-5]$/.test(values.rating) ? Number(values.rating) : undefined;
    const rewardByEmail = f.reward.enabled && f.reward.delivery !== "page";
    /** The email job sends it (through the project's own Resend key or the server's sender, within the monthly cap). */
    // The address is whatever was typed, so each one gets at most one thank-you a day from this project.
    const queueThanks = async (testimonialId: string, toEmail: string, toName: string | null) => {
      const recent = await db
        .select({ id: scheduledEmail.id })
        .from(scheduledEmail)
        .where(
          and(
            eq(scheduledEmail.projectId, p.id),
            eq(scheduledEmail.kind, "thanks"),
            eq(scheduledEmail.toEmail, toEmail.trim().toLowerCase()),
            gte(scheduledEmail.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
          ),
        )
        .get();
      if (recent) return;
      toEmail = toEmail.trim().toLowerCase();
      await db
        .insert(scheduledEmail)
        .values({ id: crypto.randomUUID(), projectId: p.id, kind: "thanks", toEmail, toName, sendAt: new Date(), sourceEventId: testimonialId })
        .onConflictDoNothing()
        .run();
    };
    const alert = (a: { authorName: string; text: string; private?: boolean; authorRole?: string; authorCompany?: string }) => {
      if (!s.alerts.slackWebhookUrl && !s.alerts.discordWebhookUrl) return;
      deps.waitUntil(
        c,
        sendAlerts(s.alerts, {
          projectName: p.name,
          authorName: a.private ? `${a.authorName} (private feedback)` : a.authorName,
          authorRole: a.authorRole,
          authorCompany: a.authorCompany,
          text: a.text,
          rating,
          inboxUrl: `${config.publicUrl}/app/p/${p.id}/inbox`,
        }),
      );
    };

    /* ----- Private feedback (usually after a low rating) ----- */
    if (values.mode === "feedback" && f.askRating && f.privateFeedback.enabled) {
      const fb = feedbackSchema.safeParse({ feedback: values.feedback, fbName: values.fbName, fbEmail: values.fbEmail });
      if (!fb.success) {
        const errors: FormErrors = {};
        for (const issue of fb.error.issues) errors[String(issue.path[0])] ??= issue.message;
        return page(errors, 400);
      }
      const authorName = fb.data.fbName ?? "Anonymous";
      const fbId = crypto.randomUUID();
      const [fbRow] = await db
        .insert(testimonial)
        .values({ id: fbId, projectId: p.id, formId: found.id, source: "form", kind: "feedback", status: "pending", authorName, authorEmail: fb.data.fbEmail, text: fb.data.feedback, rating, rewarded: f.reward.enabled })
        .returning();
      if (fbRow) emit(c, "testimonial.created", fbRow);
      // Private feedback gets the reward too: rewarding only good reviews isn't allowed.
      if (rewardByEmail && fb.data.fbEmail) await queueThanks(fbId, fb.data.fbEmail, fb.data.fbName ?? null);
      alert({ authorName, text: fb.data.feedback, private: true });
      // Every saved response counts, whatever sent it, so the numbers match the inbox.
      count(c, p.id, "form_response", found.id ?? "main", true);
      return thanks(true, fbId);
    }

    /* ----- A testimonial ----- */
    const share = f.consent === "choice" ? values.share : "public";
    const parsed = submissionSchema.safeParse({
      ...values,
      authorRole: f.fields.role ? values.authorRole : undefined,
      authorCompany: f.fields.company ? values.authorCompany : undefined,
      authorWebsite: f.fields.website ? values.authorWebsite : undefined,
      authorX: f.fields.x ? values.authorX : undefined,
      authorLinkedin: f.fields.linkedin ? values.authorLinkedin : undefined,
      rating,
      videoUrl: f.askVideo ? values.videoUrl : undefined,
      consent: f.consent === "choice" ? share === "public" || share === "anonymous" || share === "private" : values.consent === "true",
      share: share || undefined,
    });
    const errors: FormErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "text");
        errors[key === "consent" && f.consent === "choice" ? "share" : key] ??= key === "consent" && f.consent === "choice" ? "Please choose one" : issue.message;
      }
    } else if (parsed.data.videoUrl && !parseVideoUrl(parsed.data.videoUrl)) {
      errors.videoUrl = "Please use a YouTube or Loom link";
    }
    const answers: { question: string; answer: string }[] = [];
    for (const q of f.questions) {
      const answer = (values[`q_${q.id}`] ?? "").trim().slice(0, 1000);
      if (q.required && !answer) errors[`q_${q.id}`] = "Please answer this one";
      if (answer) answers.push({ question: q.prompt, answer });
    }
    const recorded = await verifiedUpload(storage, p.id, "video", f.askVideo ? values.videoKey : undefined);
    const photo = await verifiedUpload(storage, p.id, "photo", f.fields.photo ? values.photoKey : undefined);
    if (recorded === "invalid") {
      errors.videoUrl = "Your video didn't finish uploading. Please record it again.";
      delete values.videoKey;
    }
    if (photo === "invalid") {
      errors.authorName ??= "Your photo didn't finish uploading. Please choose it again.";
      delete values.photoKey;
    }
    if (!parsed.success || Object.keys(errors).length) return page(errors, 400);

    // Takes the uploaded files for this testimonial; a second form sending the same key loses.
    for (const key of [recorded && values.videoKey, photo && values.photoKey]) {
      if (!key) continue;
      const [claimed] = await db.update(upload).set({ usedAt: new Date() }).where(and(eq(upload.key, key), isNull(upload.usedAt))).returning({ key: upload.key });
      if (!claimed) return page({ text: "Your upload was already used. Please add it again." }, 400);
    }

    const { consent: _consent, share: shareChoice, ...fields } = parsed.data;
    const isPrivate = shareChoice === "private";
    const data = {
      ...fields,
      // A recorded video wins over a pasted link.
      videoUrl: recorded ?? fields.videoUrl,
      authorAvatarUrl: photo ?? undefined,
    };
    const id = crypto.randomUUID();
    const [row] = await db
      .insert(testimonial)
      .values({
        id,
        projectId: p.id,
        formId: found.id,
        source: "form",
        ...data,
        answers,
        kind: isPrivate ? "feedback" : "testimonial",
        anonymous: shareChoice === "anonymous",
        status: f.autoApprove && !isPrivate ? "approved" : "pending",
        tags: f.autoTags,
        rewarded: f.reward.enabled,
      })
      .returning();
    if (row) {
      emit(c, "testimonial.created", row);
      if (row.status === "approved") emit(c, "testimonial.approved", row);
    }

    if (data.authorEmail && ((f.confirmationEmail && !isPrivate) || rewardByEmail)) await queueThanks(id, data.authorEmail, data.authorName);
    alert({ authorName: data.authorName, text: data.text, private: isPrivate, authorRole: data.authorRole, authorCompany: data.authorCompany });
    count(c, p.id, "form_response", found.id ?? "main", true);
    return thanks(isPrivate, id);
  };

  /** A one-time signed link the browser uploads a photo or recorded video to. */
  app.post("/c/:slug/uploads", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.json({ error: "Not found" }, 404);
    const st = projectSettings(p);
    const { storage, own, videoRoom } = await uploadSetup(p, true);
    if (!storage) return c.json({ error: "Uploads aren't enabled for this form." }, 404);
    const parsed = uploadRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Invalid upload request" }, 400);
    const { kind, contentType, size } = parsed.data;
    const limits = UPLOAD_LIMITS[kind];
    const ext = limits.types[contentType];
    if (!ext) return c.json({ error: "That file type isn't supported." }, 400);
    if (size > limits.maxBytes) return c.json({ error: `That file is too big (max ${Math.round(limits.maxBytes / 1024 / 1024)} MB).` }, 400);
    if (kind === "video" && !st.form.askVideo && !st.forms.some((x) => x.askVideo)) return c.json({ error: "Videos are turned off for this form." }, 400);
    if (kind === "video" && !videoRoom) return c.json({ error: "This form can't take more uploaded videos. Paste a YouTube or Loom link instead." }, 403);
    if (!allowUpload(`${deps.clientIp(c)}:${p.id}`)) return c.json({ error: "Too many uploads. Please try again in a few minutes." }, 429);

    const today = await db
      .select({ n: countRows() })
      .from(upload)
      .where(and(eq(upload.projectId, p.id), gte(upload.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))))
      .get();
    if ((today?.n ?? 0) >= UPLOADS_PER_DAY) return c.json({ error: "This form has had a lot of uploads today. Please try again tomorrow, or paste a link instead." }, 429);

    const key = `${p.id}/${kind}/${crypto.randomUUID()}.${ext}`;
    await db.insert(upload).values({ key, projectId: p.id, store: own ? "own" : "server" }).run();
    return c.json({ key, uploadUrl: await storage.presignPut(key, contentType, size) });
  });

  app.get("/c/:slug/thanks", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const s = projectSettings(p);
    const form = (pickForm(s, c.req.query("form")) ?? pickForm(s))!.form;
    // The reward shows only to the person who just answered: ?r= names their response, from the last two hours.
    let reward: { message: string; code: string } | null = null;
    let rewardByEmail = false;
    const r = c.req.query("r");
    if (r && /^[0-9a-f-]{36}$/.test(r)) {
      const t = await db
        .select({ formId: testimonial.formId, rewarded: testimonial.rewarded, createdAt: testimonial.createdAt, authorEmail: testimonial.authorEmail })
        .from(testimonial)
        .where(and(eq(testimonial.id, r), eq(testimonial.projectId, p.id)))
        .get();
      const from = t && (t.formId ? s.forms.find((x) => x.id === t.formId) : s.form);
      if (t && from && t.rewarded && from.reward.enabled && Date.now() - t.createdAt.getTime() < 2 * 60 * 60 * 1000) {
        if (from.reward.delivery !== "email") reward = { message: from.reward.message, code: from.reward.code };
        rewardByEmail = from.reward.delivery !== "page" && !!t.authorEmail;
      }
    }
    const onWall = await db
      .select({ id: testimonial.id })
      .from(testimonial)
      .where(and(eq(testimonial.projectId, p.id), eq(testimonial.status, "approved"), eq(testimonial.kind, "testimonial")))
      .limit(1)
      .get();
    return c.html(
      <ThanksPage
        name={p.name}
        slug={p.slug}
        message={form.thankYou}
        accent={s.wall.accent}
        wallUrl={`${config.publicUrl}/w/${p.slug}`}
        isPrivate={c.req.query("private") === "1"}
        reward={reward}
        rewardByEmail={rewardByEmail}
        wallHasTestimonials={Boolean(onWall)}
      />,
    );
  });

  app.get("/c/:slug", (c) => showForm(c));
  app.post("/c/:slug", (c) => submitForm(c));
  // Extra forms. Registered after /thanks and /uploads, which are reserved form names.
  app.get("/c/:slug/:form", (c) => showForm(c, c.req.param("form")));
  app.post("/c/:slug/:form", (c) => submitForm(c, c.req.param("form")));

  /* ---------- Gravatar pictures ---------- */

  /**
   * A testimonial's Gravatar, fetched by the server so the page never carries the hash of
   * the author's email. Only for approved, named testimonials in projects that turned Gravatar on.
   */
  app.get("/avatar/:id", async (c) => {
    const id = c.req.param("id");
    if (!TESTIMONIAL_ID.test(id)) return c.body(null, 404);
    const t = await db
      .select({ t: testimonial, settings: project.settings })
      .from(testimonial)
      .innerJoin(project, eq(project.id, testimonial.projectId))
      .where(and(eq(testimonial.id, id), eq(testimonial.status, "approved"), eq(testimonial.kind, "testimonial"), isNull(project.takenDownAt)))
      .get();
    const s = t && projectSettings({ settings: t.settings });
    const on = s && (s.wall.gravatar || s.widgets.some((w) => w.gravatar));
    const source = on ? await gravatarFor(t.t) : null;
    if (!source) return c.body(null, 404);
    const res = await (deps.gravatarFetch ?? fetch)(source, { redirect: "manual" }).catch(() => null);
    const type = res?.headers.get("content-type") ?? "";
    if (!res || !res.ok || !/^image\/(png|jpeg|gif|webp)$/.test(type.split(";")[0]!.trim())) return c.body(null, 404);
    return c.body(await res.arrayBuffer(), 200, {
      "Content-Type": type,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    });
  });

  /* ---------- Walls ---------- */

  const wallUrl = (slug: string) => `${config.publicUrl}/w/${slug}`;
  /** ?widget=<id> picks one of the project's extra widgets. */
  const widgetParam = (c: Context): string | null | false => {
    const id = c.req.query("widget");
    if (!id) return null;
    return /^[a-z0-9]{1,16}$/.test(id) ? id : false;
  };

  app.get("/w/:slug", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.html(<NotFoundPage />, 404);
    const wall = (await loadWall(db, p, { badge: config.badge, emptyText: `${p.name} hasn't added any testimonials here yet. Check back soon.` }))!;
    // Star ratings in Google: every rating left through the forms, and only when turned on.
    const rich = wall.settings.richResults;
    const formSummary = rich.type === "off" ? null : await formRatings(db, p.id);
    const richData = formSummary && richResultsData(rich, p.name, formSummary);
    count(c, p.id, "wall_view", "wall");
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
        richResults={richData && formSummary ? { jsonLd: jsonForScript(richData), summary: formSummary } : null}
        rewardNote={richData && formSummary ? formSummary.rewarded > 0 : wall.testimonials.some((t) => t.rewarded)}
      />,
    );
  });

  app.get("/w/:slug/embed", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    const widget = widgetParam(c);
    const wall = p && widget !== false ? await loadWall(db, p, { badge: config.badge, widget, wallUrl: wallUrl(p.slug), publicUrl: config.publicUrl }) : null;
    if (!p || !wall) return c.html(<NotFoundPage />, 404);
    count(c, p.id, "embed_view", widget || "wall");
    c.header("Cache-Control", "public, max-age=60");
    return c.html(<EmbedPage name={p.name} html={wall.html} css={wall.css} />);
  });

  /* ---------- One testimonial ---------- */

  const testimonialUrl = (slug: string, id: string) => `${config.publicUrl}/w/${slug}/t/${id}`;

  app.get("/w/:slug/t/:id", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    const one = p && (await loadTestimonial(db, p, c.req.param("id"), { badge: config.badge, publicUrl: config.publicUrl }));
    if (!p || !one) return c.html(<NotFoundPage />, 404);
    count(c, p.id, "wall_view", SINGLE_TARGET);
    const words = one.testimonial.text;
    c.header("Cache-Control", "public, max-age=60");
    return c.html(
      <TestimonialPage
        name={p.name}
        slug={p.slug}
        url={testimonialUrl(p.slug, one.testimonial.id)}
        authorName={one.testimonial.authorName}
        description={words.length > 155 ? `${words.slice(0, 152)}…` : words}
        html={one.html}
        css={one.css}
        accent={one.look.accent}
      />,
    );
  });

  app.get("/w/:slug/t/:id/embed", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    const one = p && (await loadTestimonial(db, p, c.req.param("id"), { badge: config.badge, publicUrl: config.publicUrl }));
    if (!p || !one) return c.html(<NotFoundPage />, 404);
    count(c, p.id, "embed_view", SINGLE_TARGET);
    c.header("Cache-Control", "public, max-age=60");
    return c.html(<EmbedPage name={p.name} html={one.html} css={one.css} />);
  });

  /** An image for GitHub READMEs: ![What people say](…/w/slug/readme.svg) */
  app.get("/w/:slug/readme.svg", async (c) => {
    const p = await findProjectBySlug(db, c.req.param("slug"));
    if (!p) return c.text("Not found", 404);
    const wall = (await loadWall(db, p, { badge: config.badge, publicUrl: config.publicUrl }))!;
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
    const widget = widgetParam(c);
    // float=1 comes from the embed script: a toast floats over the host page.
    const float = c.req.query("float") === "1";
    // ?testimonial=<id> shows just that one (approved) testimonial.
    const one = c.req.query("testimonial");
    if (one !== undefined) {
      const single = p && TESTIMONIAL_ID.test(one) ? await loadTestimonial(db, p, one, { badge: config.badge, publicUrl: config.publicUrl }) : null;
      if (!p || !single) return c.json({ error: "Not found" }, 404);
      if (float) count(c, p.id, "embed_view", SINGLE_TARGET);
      c.header("Cache-Control", "public, max-age=60");
      return c.json({
        name: p.name,
        slug: p.slug,
        url: testimonialUrl(p.slug, single.testimonial.id),
        widget: null,
        layout: single.look.layout,
        settings: single.look,
        fonts: widgetFontCss(`${config.publicUrl}/assets/fonts`),
        testimonials: [single.testimonial],
        html: single.html,
        css: single.css,
      });
    }
    const wall = p && widget !== false ? await loadWall(db, p, { badge: config.badge, widget, float, wallUrl: wallUrl(p.slug), publicUrl: config.publicUrl }) : null;
    if (!p || !wall) return c.json({ error: "Not found" }, 404);
    // The embed script asks with float=1: that's a view on a customer's site. Other API use isn't.
    if (float) count(c, p.id, "embed_view", widget || "wall");
    c.header("Cache-Control", "public, max-age=60");
    return c.json({
      name: p.name,
      slug: p.slug,
      url: wallUrl(p.slug),
      widget: widget || null,
      layout: wall.look.layout,
      settings: wall.look,
      /** @font-face rules the embed script adds to the page, for templates that use them. */
      fonts: usesBrandFonts(wall.look.layout) ? widgetFontCss(`${config.publicUrl}/assets/fonts`) : "",
      testimonials: wall.testimonials,
      html: wall.html,
      css: wall.css,
    });
  });

  return app;
}
