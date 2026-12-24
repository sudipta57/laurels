import { createMcpHandler, McpServer, type AuthInfo } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { user as userTable, type Database, type User } from "@laurels/db";
import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { userFromBearer } from "./apikeys.ts";
import { MCP_SCOPE, mcpResource, type Auth } from "./auth.ts";
import { hasConsent } from "./routes/aiapps.ts";
import { WAITLIST_CLOSED, type Config } from "./config.ts";
import { appAccess } from "./instance.ts";
import { INTERNAL_USER, type ApiEnv } from "./routes/api.ts";

/**
 * The MCP server: lets people use their own AI app (Claude, ChatGPT, Cursor…) with their
 * testimonials. It runs on their AI subscription, not ours.
 *
 * Every tool is a thin wrapper over the REST API, called in-process as the signed-in user,
 * so roles, validation and webhooks work exactly as they do in the dashboard.
 */

const INSTRUCTIONS = `Laurels collects customer testimonials for the user's products ("projects").
Start with list_projects. Rules when you quote testimonials anywhere public:
- anonymous: true means show "Verified customer" instead of the name, and no company or photo.
- rewarded: true means the person got a thank-you reward; say "Got a thank-you reward" next to the quote.
- kind "feedback" is private feedback: never quote it publicly.
Email addresses are never shared with you.`;

/** What a tool gets back from the REST API. */
type ApiResult = { ok: boolean; status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Call = (method: string, path: string, body?: unknown) => Promise<ApiResult>;

interface Inbox {
  id: string;
  authorName: string;
  authorRole: string | null;
  authorCompany: string | null;
  authorEmail?: string | null;
  text: string;
  rating: number | null;
  status: string;
  kind: string;
  tags: string[];
  highlights: string[];
  favourite: boolean;
  rewarded: boolean;
  anonymous: boolean;
  source: string;
  createdAt: string;
  videoUrl: string | null;
  sourceUrl: string | null;
  projectId?: string;
  answers?: unknown;
  authorWebsite?: string | null;
  authorX?: string | null;
  authorLinkedin?: string | null;
  formId?: string | null;
}

const text = (data: unknown) => ({ content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] });
const failure = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const apiError = (r: ApiResult) => failure(r.body?.error ?? `Laurels answered ${r.status}`);

/** The compact form tools return. Never includes the email address. */
function brief(t: Inbox) {
  return {
    id: t.id,
    author: t.authorName,
    role: t.authorRole,
    company: t.authorCompany,
    rating: t.rating,
    text: t.text,
    status: t.status,
    kind: t.kind,
    tags: t.tags,
    highlights: t.highlights,
    favourite: t.favourite,
    rewarded: t.rewarded,
    anonymous: t.anonymous,
    source: t.source,
    date: t.createdAt,
    hasVideo: Boolean(t.videoUrl),
  };
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

/** The server for one request, acting as `user` through `call`. */
export function buildMcpServer(call: Call, publicUrl: string): McpServer {
  const server = new McpServer({ name: "laurels", title: "Laurels", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  type Project = { id: string; name: string; slug: string; role: string; counts?: { total: number; pending: number } };
  /** A project by id or slug, among those the user can open. */
  async function findProject(ref: string): Promise<Project | string> {
    const r = await call("GET", "/projects");
    if (!r.ok) return r.body?.error ?? "Couldn't list projects";
    const want = ref.trim().toLowerCase();
    const p = (r.body as Project[]).find((x) => x.id === ref.trim() || x.slug === want || x.name.toLowerCase() === want);
    return p ?? `No project "${ref}". Call list_projects to see the ones you can open.`;
  }

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description: "The products (projects) you collect testimonials for, with your role in each, how many testimonials they have and how many wait for review, and their public links.",
      annotations: READ_ONLY,
    },
    async () => {
      const r = await call("GET", "/projects");
      if (!r.ok) return apiError(r);
      return text(
        (r.body as Project[]).map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          yourRole: p.role,
          testimonials: p.counts?.total ?? 0,
          waitingForReview: p.counts?.pending ?? 0,
          wallPage: `${publicUrl}/w/${p.slug}`,
          collectionLink: `${publicUrl}/c/${p.slug}`,
        })),
      );
    },
  );

  server.registerTool(
    "list_testimonials",
    {
      title: "List testimonials",
      description:
        "Testimonials in a project, newest first, with filters. Use it to find quotes for a page or post, or to see what waits for review. Private feedback is left out unless kind is \"feedback\" or \"any\".",
      inputSchema: z.object({
        project: z.string().describe("The project's id, slug or name"),
        status: z.enum(["pending", "approved", "hidden", "any"]).default("any").describe("pending = waiting for review"),
        kind: z.enum(["testimonial", "feedback", "any"]).default("testimonial").describe("feedback = private feedback, never for public use"),
        search: z.string().max(200).optional().describe("Words to look for in the text, name, role or company"),
        tag: z.string().max(30).optional(),
        minRating: z.number().int().min(1).max(5).optional(),
        limit: z.number().int().min(1).max(100).default(20),
        offset: z.number().int().min(0).default(0),
      }),
      annotations: READ_ONLY,
    },
    async (args) => {
      const p = await findProject(args.project);
      if (typeof p === "string") return failure(p);
      const r = await call("GET", `/projects/${p.id}/testimonials${args.status === "any" ? "" : `?status=${args.status}`}`);
      if (!r.ok) return apiError(r);
      const needle = args.search?.trim().toLowerCase();
      const tag = args.tag?.trim().toLowerCase();
      const matches = (r.body as Inbox[]).filter(
        (t) =>
          (args.kind === "any" || t.kind === args.kind) &&
          (!tag || t.tags.some((x) => x.toLowerCase() === tag)) &&
          (!args.minRating || (t.rating ?? 0) >= args.minRating) &&
          (!needle || [t.text, t.authorName, t.authorRole, t.authorCompany].some((v) => v?.toLowerCase().includes(needle))),
      );
      return text({ project: p.name, total: matches.length, offset: args.offset, testimonials: matches.slice(args.offset, args.offset + args.limit).map(brief) });
    },
  );

  server.registerTool(
    "get_testimonial",
    {
      title: "Get one testimonial",
      description: "Everything about one testimonial: the words, answers to extra questions, links, and, when it's approved, its own page and embed code.",
      inputSchema: z.object({ id: z.string().describe("The testimonial's id") }),
      annotations: READ_ONLY,
    },
    async ({ id }) => {
      const r = await call("GET", `/testimonials/${encodeURIComponent(id)}`);
      if (!r.ok) return apiError(r);
      const t = r.body as Inbox;
      const projects = await call("GET", "/projects");
      const slug = (projects.body as Project[] | undefined)?.find((p) => p.id === t.projectId)?.slug;
      const shareable = slug && t.status === "approved" && t.kind === "testimonial";
      return text({
        ...brief(t),
        answers: t.answers,
        videoUrl: t.videoUrl,
        sourceUrl: t.sourceUrl,
        website: t.authorWebsite,
        x: t.authorX,
        linkedin: t.authorLinkedin,
        ...(shareable && {
          page: `${publicUrl}/w/${slug}/t/${t.id}`,
          embedHtml: `<div data-laurels-wall="${slug}" data-laurels-testimonial="${t.id}"></div>\n<script src="${publicUrl}/widget.js" async></script>`,
        }),
      });
    },
  );

  server.registerTool(
    "update_testimonial",
    {
      title: "Update a testimonial",
      description:
        "Approve or hide a testimonial, mark it as a favourite (favourites show first on walls), replace its tags, or set the words to highlight on walls. Needs the editor role.",
      inputSchema: z.object({
        id: z.string(),
        status: z.enum(["approved", "hidden", "pending"]).optional().describe("approved = shown on walls"),
        favourite: z.boolean().optional(),
        tags: z.array(z.string().min(1).max(30)).max(10).optional().describe("Replaces all tags"),
        highlights: z.array(z.string().min(1).max(300)).max(5).optional().describe("Exact words from the testimonial; replaces all highlights"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, ...changes }) => {
      if (!Object.values(changes).some((v) => v !== undefined)) return failure("Say what to change: status, favourite, tags or highlights.");
      const r = await call("PATCH", `/testimonials/${encodeURIComponent(id)}`, changes);
      return r.ok ? text(brief(r.body as Inbox)) : apiError(r);
    },
  );

  server.registerTool(
    "add_testimonial",
    {
      title: "Add a testimonial",
      description:
        "Adds praise you found elsewhere (an email, a post, a chat) to a project's inbox. It waits for review unless approve is true. Only add words the person actually wrote, and only with their permission to share them. Needs the editor role.",
      inputSchema: z.object({
        project: z.string().describe("The project's id, slug or name"),
        authorName: z.string().min(1).max(80),
        text: z.string().min(1).max(5000).describe("Their exact words"),
        rating: z.number().int().min(1).max(5).optional(),
        authorRole: z.string().max(80).optional(),
        authorCompany: z.string().max(80).optional(),
        sourceUrl: z.string().url().optional().describe("Where it was posted, if public"),
        date: z.string().optional().describe("When they said it (ISO date)"),
        tags: z.array(z.string().min(1).max(30)).max(10).optional(),
        approve: z.boolean().default(false).describe("Show it on walls straight away"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const p = await findProject(args.project);
      if (typeof p === "string") return failure(p);
      const row = {
        authorName: args.authorName,
        text: args.text,
        rating: args.rating,
        authorRole: args.authorRole,
        authorCompany: args.authorCompany,
        sourceUrl: args.sourceUrl,
        createdAt: args.date,
        tags: args.tags?.join(","),
      };
      const r = await call("POST", `/projects/${p.id}/import/rows`, { status: args.approve ? "approved" : "pending", source: "mcp", rows: [row] });
      if (!r.ok) return apiError(r);
      if (r.body.duplicates) return text(`${args.authorName} already has this testimonial in ${p.name}; nothing was added.`);
      if (r.body.failed) return failure(`Couldn't add it: ${r.body.errors?.[0]?.error ?? "invalid input"}`);
      return text({ added: true, id: r.body.ids?.[0], project: p.name, status: args.approve ? "approved" : "pending" });
    },
  );

  server.registerTool(
    "get_numbers",
    {
      title: "Get numbers",
      description: "Form visits, responses and response rate, and views of the wall, each widget and single-testimonial pages, for the last 7, 30 or 90 days.",
      inputSchema: z.object({
        project: z.string().describe("The project's id, slug or name"),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
      }),
      annotations: READ_ONLY,
    },
    async ({ project, days }) => {
      const p = await findProject(project);
      if (typeof p === "string") return failure(p);
      const r = await call("GET", `/projects/${p.id}/stats?days=${days}`);
      return r.ok ? text({ project: p.name, ...r.body }) : apiError(r);
    },
  );

  return server;
}

/** `extra` on the request's auth info: who it is and how to reach the API as them. */
interface McpAuthExtra {
  user: User;
  call: Call;
}

/**
 * Mounts POST /mcp. Two ways to sign in:
 * - a personal API key (`Authorization: Bearer lw_…`), for apps where you paste a header;
 * - an OAuth access token from Laurels' own OAuth server (Better Auth's mcp plugin), which
 *   the Claude and ChatGPT apps get by sending the person through sign-in and consent.
 */
export function mcpRoutes(api: Hono<ApiEnv>, db: Database, config: Config, auth: Auth) {
  const handler = createMcpHandler(({ authInfo }) => {
    const extra = authInfo?.extra as McpAuthExtra | undefined;
    if (!extra) throw new Error("MCP request without a signed-in user");
    return buildMcpServer(extra.call, config.publicUrl);
  });

  const app = new Hono();
  // AI apps that run in a browser need CORS. Sign-in is a bearer token, never a cookie, so any origin is fine.
  app.use(
    "/mcp",
    cors({
      origin: "*",
      allowMethods: ["POST", "GET", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type", "Accept", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Name", "Mcp-Session-Id", "Last-Event-ID"],
      exposeHeaders: ["WWW-Authenticate", "Mcp-Session-Id"],
    }),
  );

  /** Serves the request as `user`. */
  const serve = async (c: Context, request: Request, user: User, token: string, clientId: string, scopes: string[]) => {
    if ((await appAccess(db, config, user)) !== "ok") {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message: WAITLIST_CLOSED } }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }
    const call: Call = async (method, path, body) => {
      const res = await api.request(
        path,
        { method, headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
        { [INTERNAL_USER]: user },
        executionCtx(c),
      );
      const json = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, body: json };
    };
    const authInfo: AuthInfo = { token, clientId, scopes, extra: { user, call } satisfies McpAuthExtra };
    return handler.fetch(request, { authInfo });
  };

  app.all("/mcp", async (c) => {
    const header = c.req.header("authorization");
    const key = header?.match(/^Bearer\s+(lw_\S+)$/i)?.[1];
    if (key) {
      const user = await userFromBearer(db, header);
      if (!user) return unauthorized("That API key isn't valid. Make a new one in Laurels under Account → API keys.");
      return serve(c, c.req.raw, user, key, "laurels-api-key", [MCP_SCOPE]);
    }
    // Anything else is an OAuth access token (or nothing, which gets the challenge that starts sign-in).
    return requireMcpAuth(
      auth,
      async (request, claims) => {
        const user = claims.sub ? await db.select().from(userTable).where(eq(userTable.id, claims.sub)).get() : undefined;
        if (!user) return unauthorized("This account no longer exists.");
        const clientId = String(claims.azp ?? "");
        // Disconnecting an app in Laurels takes effect now, not when its token runs out.
        if (!clientId || !(await hasConsent(db, user.id, clientId))) return unauthorized("This app was disconnected from Laurels. Connect it again to continue.");
        const scopes = typeof claims.scope === "string" ? claims.scope.split(" ") : [];
        return serve(c, request, user, header!.replace(/^Bearer\s+/i, ""), clientId, scopes);
      },
      { resource: mcpResource(config), requiredScopes: [MCP_SCOPE] },
    )(c.req.raw);
  });

  return app;
}

/** Workers have an execution context (for background work like webhooks); Node doesn't. */
function executionCtx(c: Context) {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

function unauthorized(message = "Sign in with a Laurels API key: send Authorization: Bearer lw_… (make one under Account → API keys).") {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }), {
    status: 401,
    headers: { "Content-Type": "application/json", "WWW-Authenticate": `Bearer realm="Laurels", error="invalid_token"` },
  });
}
