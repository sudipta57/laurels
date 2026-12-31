/**
 * `pnpm demo`: Laurels on http://localhost:3100 with a fresh demo database (data/demo.db): an account,
 * a teammate, a project full of testimonials, a second form, two widgets and two months of numbers.
 * Running it again starts over. Emails (invites, password resets, "ask by email") print in the terminal.
 * See DEMO.md for a tour.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dailyCount, testimonial, user } from "@laurels/db";
import { createNodeDatabase } from "@laurels/db/node";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const here = dirname(fileURLToPath(import.meta.url));
const port = process.env.DEMO_PORT ?? "3100";
// A second demo on another port (DEMO_PORT=3300) gets its own file, so it can't wipe the first one's.
const dbPath = resolve(here, port === "3100" ? "../data/demo.db" : `../data/demo-${port}.db`);
const origin = `http://localhost:${port}`;

/** The demo's sign-ins. Local demo data only: never use these anywhere else. */
const DEMO = {
  owner: { name: "Jordan Lee", email: "demo@laurels.test" },
  teammate: { name: "Sam Patel", email: "sam@laurels.test" },
  password: "laurels-demo",
};

if (!existsSync(resolve(here, "../../dashboard/dist/index.html"))) {
  console.error("The dashboard isn't built yet. Run `pnpm demo` from the repository's top folder: it builds it first.");
  process.exit(1);
}

// A fresh database every time. Only this file is removed, never the real one.
mkdirSync(dirname(dbPath), { recursive: true });
for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) rmSync(f, { force: true });

Object.assign(process.env, {
  DATABASE_PATH: dbPath,
  PORT: port,
  PUBLIC_URL: origin,
  // Emails go to made-up addresses, so they print here instead of being sent.
  EMAIL_PROVIDER: "log",
  EMAIL_FROM: process.env.EMAIL_FROM || "Laurels <hello@laurels.test>",
  EMAIL_JOB_INTERVAL: "15",
});

const db = createNodeDatabase(dbPath, resolve(here, "../../../packages/db/migrations"));
const { app } = createApp(db, loadConfig(process.env), {
  clientIp: () => "127.0.0.1",
  waitUntil: (_c, work) => void work.catch(() => {}),
});

async function call<T = unknown>(path: string, init: { method?: string; json?: unknown; cookie?: string } = {}): Promise<{ data: T; res: Response }> {
  const headers: Record<string, string> = { Origin: origin, "Content-Type": "application/json" };
  if (init.cookie) headers.Cookie = init.cookie;
  const res = await app.request(`${origin}${path}`, { method: init.method ?? (init.json ? "POST" : "GET"), headers, body: init.json ? JSON.stringify(init.json) : undefined });
  if (!res.ok) throw new Error(`Demo setup failed at ${path}: ${res.status} ${await res.text()}`);
  return { data: (res.status === 204 ? null : await res.json()) as T, res };
}

async function signUp(who: { name: string; email: string }): Promise<string> {
  const { res } = await call("/api/auth/sign-up/email", { json: { ...who, password: DEMO.password } });
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

const owner = await signUp(DEMO.owner);
const teammate = await signUp(DEMO.teammate);
// Their addresses are made up, so there's no confirmation link to click: joining a team needs a confirmed one.
await db.update(user).set({ emailVerified: true }).run();

// ---------- The main project ----------

const { data: paperplane } = await call<{ id: string }>("/api/projects", { json: { name: "Paperplane", slug: "paperplane" }, cookie: owner });

await call(`/api/projects/${paperplane.id}`, {
  method: "PATCH",
  cookie: owner,
  json: {
    settings: {
      form: {
        heading: "How is Paperplane working for you?",
        prompt: "What changed since you started sending invoices with Paperplane?",
        welcome: { enabled: true, title: "Got two minutes?", message: "Your words help other freelancers decide if Paperplane is right for them." },
        questions: [{ id: "friend", prompt: "What would you tell a friend about Paperplane?", tip: "", required: false }],
        fields: { role: true, company: true, photo: true, website: true, x: false, linkedin: false },
      },
      forms: [
        {
          id: "onboard",
          name: "After onboarding",
          slug: "onboarding",
          heading: "How was getting started?",
          prompt: "How did your first week with Paperplane go?",
          autoTags: ["onboarding"],
        },
      ],
      wall: { layout: "grid", accent: "#1D2B4F" },
      widgets: [
        { id: "home", name: "Homepage carousel", layout: "carousel", minRating: 4 },
        { id: "pricing", name: "Pricing page badge", layout: "badge" },
      ],
    },
  },
});

// The teammate joins as an editor; one more invite waits for an answer.
const { data: invite } = await call<{ inviteUrl: string }>(`/api/projects/${paperplane.id}/members`, { json: { email: DEMO.teammate.email, role: "editor" }, cookie: owner });
await call(`/api/invites/${invite.inviteUrl.split("/").pop()}/accept`, { method: "POST", cookie: teammate });
await call(`/api/projects/${paperplane.id}/members`, { json: { email: "riley@example.com", role: "viewer" }, cookie: owner });

// ---------- Testimonials ----------

const DAY = 86_400_000;
/** That many days ago at about `hour` o'clock (UTC), never later than now. */
const ago = (days: number, hour = 10) => new Date(Math.min(Date.now() - 60_000, Date.now() - days * DAY - (Date.now() % DAY) + hour * 3_600_000));

type Row = Partial<typeof testimonial.$inferInsert> & { authorName: string; text: string; daysAgo: number };
const rows: Row[] = [
  { daysAgo: 58, authorName: "Maya Okafor", authorRole: "Brand designer", authorCompany: "Okafor Studio", rating: 5, status: "approved", favourite: true, tags: ["getting-paid"],
    text: "I used to chase clients for weeks. Now invoices go out the day a project ends and most are paid within five days. Paperplane paid for itself in the first month.",
    highlights: ["paid within five days"], authorEmail: "maya@example.com", authorWebsite: "https://example.com" },
  { daysAgo: 51, authorName: "Tom Becker", authorRole: "Freelance developer", rating: 5, status: "approved", tags: ["time-saved"],
    text: "Setting up recurring invoices took ten minutes. I haven't thought about billing since.", authorEmail: "tom@example.com",
    answers: [{ question: "What would you tell a friend about Paperplane?", answer: "Just try it for one month of invoices." }] },
  { daysAgo: 44, authorName: "Lucía Fernández", authorRole: "Copywriter", authorCompany: "Palabra Co", rating: 4, status: "approved", tags: ["support"],
    text: "Support answered my tax question in under an hour, on a Sunday. The reminders are polite enough that clients don't mind them.", authorEmail: "lucia@example.com" },
  { daysAgo: 39, authorName: "Priya Raman", authorRole: "UX consultant", rating: 5, status: "approved", favourite: true, tags: ["getting-paid", "time-saved"],
    text: "The client portal is the best part. Clients see every invoice in one place and pay by card, so I stopped getting 'which invoice was that?' emails.",
    highlights: ["pay by card"], authorEmail: "priya@example.com" },
  { daysAgo: 33, authorName: "Daniel Kim", authorRole: "Photographer", rating: 5, status: "approved", source: "csv", rewarded: true, tags: ["time-saved"],
    text: "Sending quotes and turning them into invoices with one click saves me an evening every month." },
  { daysAgo: 27, authorName: "Leo Martin", authorRole: "Architect", rating: 4, status: "approved", anonymous: true, authorEmail: "leo@example.com",
    text: "Clear pricing, no surprise fees, and exports my accountant actually likes." },
  { daysAgo: 21, authorName: "Grace Mensah", authorRole: "Video editor", authorCompany: "Cutline", rating: 5, status: "approved", formId: "onboard", tags: ["onboarding"],
    text: "I imported my old client list and sent my first invoice in the same afternoon. Getting started was painless.", authorEmail: "grace@example.com" },
  { daysAgo: 16, authorName: "Oliver Hughes", authorRole: "Illustrator", rating: 4, status: "approved", source: "csv",
    text: "Late fees go on automatically, which means I never have to have the awkward conversation." },
  { daysAgo: 11, authorName: "Aisha Rahman", authorRole: "Marketing consultant", authorCompany: "North & Co", rating: 5, status: "approved", tags: ["support"],
    text: "Moved over from a big accounting suite. Paperplane does the five things I need and nothing I don't.", authorEmail: "aisha@example.com" },
  { daysAgo: 8, authorName: "Ben Carter", rating: 3, status: "hidden", authorEmail: "ben@example.com",
    text: "Good app. Would love a dark mode." },
  // New ones waiting in the inbox.
  { daysAgo: 3, authorName: "Sofia Rossi", authorRole: "Interior designer", rating: 5, status: "pending", authorEmail: "sofia@example.com",
    text: "My clients keep telling me how professional my invoices look now. Small thing, big difference." },
  { daysAgo: 2, authorName: "Kenji Watanabe", authorRole: "Translator", rating: 5, status: "pending", formId: "onboard", tags: ["onboarding"], authorEmail: "kenji@example.com",
    text: "Invoices in yen and euros from one account, with the right tax lines for each. Exactly what I needed." },
  { daysAgo: 1, authorName: "Hannah Schmidt", authorRole: "Podcast producer", rating: 4, status: "pending", authorEmail: "hannah@example.com",
    text: "Took a few tries to get my logo right on the invoice, but since then it's been smooth sailing.",
    answers: [{ question: "What would you tell a friend about Paperplane?", answer: "Worth it if you send more than three invoices a month." }] },
  { daysAgo: 0, authorName: "Marcus Bell", authorRole: "Web developer", rating: 5, status: "pending", source: "csv",
    text: "Five years of freelancing and this is the first invoicing tool I don't dread opening." },
  // Private feedback from low ratings: only the team sees these.
  { daysAgo: 6, authorName: "Chris Doyle", rating: 2, status: "pending", kind: "feedback", authorEmail: "chris@example.com",
    text: "The mobile app logs me out every few days. Please fix that." },
  { daysAgo: 13, authorName: "Eva Novak", rating: 3, status: "pending", kind: "feedback",
    text: "I couldn't find how to add a second business. Ended up emailing support." },
];

for (const { daysAgo, ...r } of rows) {
  const when = ago(daysAgo, 9 + (daysAgo % 8));
  await db.insert(testimonial).values({ id: crypto.randomUUID(), projectId: paperplane.id, createdAt: when, updatedAt: when, ...r }).run();
}

// ---------- Two months of numbers ----------

/** The same "random" numbers every run. */
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const counts: (typeof dailyCount.$inferInsert)[] = [];
for (let d = 59; d >= 0; d--) {
  const day = ago(d).toISOString().slice(0, 10);
  const growth = 1 + (59 - d) / 40;
  const responses = rows.filter((r) => r.daysAgo === d && r.source !== "csv");
  const main = responses.filter((r) => !r.formId).length;
  const onboard = responses.length - main;
  const add = (kind: (typeof counts)[number]["kind"], target: string, count: number) => count > 0 && counts.push({ projectId: paperplane.id, day, kind, target, count });
  add("form_view", "main", Math.round((1 + rand() * 2.5) * growth) + main * 2);
  add("form_view", "onboard", Math.round(rand() * 1.2 * growth) + onboard * 2);
  add("form_response", "main", main);
  add("form_response", "onboard", onboard);
  add("wall_view", "wall", Math.round((10 + rand() * 25) * growth));
  add("embed_view", "home", Math.round((40 + rand() * 80) * growth));
  add("embed_view", "pricing", Math.round((15 + rand() * 30) * growth));
}
await db.insert(dailyCount).values(counts).run();

// ---------- A second, smaller project ----------

const { data: kiteboard } = await call<{ id: string }>("/api/projects", { json: { name: "Kiteboard", slug: "kiteboard" }, cookie: owner });
for (const [i, t] of [
  { authorName: "Noah Fischer", authorRole: "Product manager", rating: 5, text: "Our roadmap finally lives in one place the whole team can see." },
  { authorName: "Zara Ahmed", authorRole: "Founder", rating: 4, text: "Simple boards, quick to set up, and the guest links are great for clients." },
].entries()) {
  const when = ago(20 - i * 9);
  await db.insert(testimonial).values({ id: crypto.randomUUID(), projectId: kiteboard.id, status: "approved", createdAt: when, updatedAt: when, ...t }).run();
}

console.log(`
  Laurels demo is ready.

  Open      ${origin}/app/
  Sign in   ${DEMO.owner.email} (owner)   or   ${DEMO.teammate.email} (editor)
  Password  ${DEMO.password}

  Wall      ${origin}/w/paperplane
  Form      ${origin}/c/paperplane

  Emails print below. Press Ctrl+C to stop. Run \`pnpm demo\` again to start over.
`);

await import("./node.ts");
