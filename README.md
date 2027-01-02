# 🌿 Laurels

**Open-source testimonial wall. Free forever, unlimited testimonials, your data.**

Collect testimonials with one link, approve the best ones, and show them on your site with one snippet, as a public page, or as a static HTML file that search engines can read.

**[Use it free](https://laurels.codewithsudipta.com)**, or run your own copy. See the [roadmap](ROADMAP.md) for what's next.

## What works today

- **Collection form** (`/c/<slug>`, plus extra forms at `/c/<slug>/<form>`): one step at a time on any phone. Optional welcome page, star rating, private feedback for low ratings (never shown publicly), up to five extra questions, video recorded in the browser or a YouTube/Loom link, photo, website and social links, and a choice to share with or without a name. Works without JavaScript, with spam protection (honeypot and rate limit).
- **Form options**: auto-approve, auto-tags, pause, a thank-you email to the customer, and an optional thank-you reward (a coupon on the thank-you page or by email) for everyone who answers, private feedback included. Testimonials given for a reward are labelled wherever they're shown.
- **Inbox**: approve, hide, favourite, tag, highlight the best words, delete; private feedback kept separate. Search and filter by stars, source, tag, form and text or video, then approve, hide, tag or delete many at once.
- **Dashboard**: a Get started guide that ticks itself off as you go, new testimonials appearing in the inbox without a reload, Undo after approving or hiding, a warning before you lose unsaved changes, and on phones a menu of tabs along the bottom. Each project can be renamed or deleted from its Settings tab.
- **Ask by email**: paste a list of customers and send them your own short message with a link to your form (their name and email filled in), plus one optional reminder. Everyone can unsubscribe, and people who already left a testimonial or were asked lately are skipped.
- **Connections**: bring your own services per project: an S3-compatible bucket (Cloudflare R2, Amazon S3…) for photo and video uploads, checked before it's saved, and your own Resend or Amazon SES sender. Keys are encrypted and never shown again ([docs/connections](docs/connections/README.md)).
- **Wall and widgets**: the wall page plus up to 20 widgets per project, each with its own template and testimonials. Eleven templates: masonry, carousel, marquee, list, pull quotes, single, hero quote, rating badge ("4.9 ★ from 120 testimonials"), avatar strip, company logos and a toast popup. Highlighted words, source icons (X, LinkedIn, G2…), initials or an opt-in Gravatar photo when there's none, light or dark, accent colour, live preview. Choose testimonials automatically by tag, form, rating or type (new ones appear on their own), or pick them by hand.
- **Share one testimonial**: its own page (`/w/<slug>/t/<id>`), an embed, and image cards in five designs and three sizes, for X and LinkedIn posts, square posts and stories.
- **Public wall page** (`/w/<slug>`): server-rendered with the average rating, so search engines can index it.
- **Numbers**: form visits, responses and response rate per form, and views of the wall page, the wall and each widget, by day for the last 7, 30 or 90 days. Counted without cookies or anything about visitors (one number per day); bots and link previews don't count.
- **Stars in Google results** (optional): the wall page tells Google the average rating of a product or app, counting every star rating left through your forms (imports don't count, as Google requires).
- **Embed widget** (`/widget.js`, under 1 KB gzipped): renders inside Shadow DOM, so your site's CSS can't break it. Walls added after the page loads (single-page apps, page builders) appear on their own.
- **Guides for 19 site builders**: Wix, Squarespace, Shopify, Webflow, Framer, WordPress, Elementor, Carrd, Bubble, Kajabi, Ghost, Google Sites, Hostinger, GoDaddy, systeme.io, HubSpot, Teachable, Notion and plain HTML ([docs/embed](docs/embed/README.md)). The dashboard gives short steps and the right code for each, including which plan the builder needs.
- **Notion / iframe embed** (`/w/<slug>/embed`, or `/w/<slug>/embed?widget=<id>` for a widget).
- **Static export**: download your wall as plain HTML or JSON.
- **Sign-in and your account**: email and password, plus GitHub and Google when configured. Forgot password by email (when the server can send email; a reset also deletes your API keys and disconnects AI apps), change your name or password, and delete your account along with its projects and uploaded files. With an email sender, people confirm their address before joining a team or sending Ask by email through the server.
- **Video recording and photos** (optional): customers record up to 90 seconds in the browser; files go straight to your S3-compatible storage (R2, S3, MinIO). See [docs/self-hosting/storage.md](docs/self-hosting/storage.md).
- **Imports**: paste an X post link (read automatically); reviews from G2, Capterra, Trustpilot, Google, LinkedIn, Product Hunt and others with their stars and date (each site's rule for reusing reviews is shown); your own app's App Store reviews through Apple's API; Google Play's monthly reviews file; or a CSV export from another tool. **Switching from Senja or Testimonial.to?** Their CSV exports are recognised: names, words, ratings, dates, photos and tags come over, people who didn't consent come in hidden, and you're told how many videos to download first.
- **Alerts**: Slack and Discord messages for new testimonials.
- **Webhooks**: signed JSON for new responses and approvals, for Zapier, Make or your own code ([docs/integrations/webhooks.md](docs/integrations/webhooks.md)).
- **Use it from your AI app (MCP)**: Claude, ChatGPT, Cursor and others can find quotes, approve and tag testimonials, add new ones and read your numbers, on your own AI plan. Claude and ChatGPT sign in with OAuth; others use an API key ([docs/integrations/mcp.md](docs/integrations/mcp.md)).
- **Team**: invite people as admins, editors or viewers. Invitations work for 14 days, and stop if the admin who sent them leaves or is demoted. Editors approve testimonials and change walls and forms; viewers only read; admins also handle the team, alerts, sale emails and webhooks.
- **Browser extension**: right-click any praise on the web to save it ([apps/extension](apps/extension)).
- **WordPress plugin**: `[laurels wall="your-slug"]`, or `[laurels wall="your-slug" widget="id"]` for a widget ([plugins/wordpress](plugins/wordpress)).
- **API keys**: for the extension and your own scripts.

## Quick start

Requires Node 22+ and pnpm.

```bash
pnpm install
cp .env.example .env   # then set BETTER_AUTH_SECRET
pnpm build
pnpm start             # http://localhost:3000
```

Open `http://localhost:3000/app/`, create an account, create a project, and share its collection link.

## Try it with demo data

```bash
pnpm install
pnpm demo              # http://localhost:3100/app/
```

This starts a fresh copy with a made-up project full of testimonials, a second form, two widgets, a teammate and two months of numbers. It uses its own database and starts over each time. The demo sign-ins and a 15-minute tour are in [DEMO.md](DEMO.md).

## Deploy

- **Docker** (any server): [docs/self-hosting/docker.md](docs/self-hosting/docker.md)
- **Cloudflare Workers + D1** (how the hosted version runs): [docs/self-hosting/cloudflare.md](docs/self-hosting/cloudflare.md)

## Development

```bash
pnpm dev
```

- Server: http://localhost:3000 (public pages and API, restarts on change)
- Dashboard: http://localhost:5173/app/ (Vite, hot reload, proxies the API)

After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a migration. Migrations run automatically on start.

Tests:

```bash
pnpm test                                        # unit and integration tests
pnpm --filter @laurels/extension e2e             # browser extension in real Chrome (server on :3000)
node apps/web/tests/e2e-uploads.mjs              # video + photo uploads (server with MinIO storage)
docker run --rm -v "$PWD/plugins/wordpress":/w -w /w php:8.3-cli php tests/run.php   # WordPress plugin
```

## Embed on your site

```html
<div data-laurels-wall="your-slug"></div>
<script src="https://YOUR-LAURELS-URL/widget.js" async></script>
```

Anything you put inside the `div` (for example the static HTML export) shows until the widget loads, which helps SEO.

## Project layout

```
apps/
  web/          Hono server: API, sign-in, public pages, widget endpoint   (AGPL-3.0)
  dashboard/    React + Vite dashboard served at /app                      (AGPL-3.0)
  extension/    Chrome extension (Manifest V3)                             (MIT)
packages/
  db/           Drizzle schema and SQLite migrations                       (MIT)
  shared/       Validation and the wall renderer used everywhere           (MIT)
  widget/       Embed script                                               (MIT)
plugins/
  wordpress/    [laurels] shortcode plugin                                 (GPL-2.0-or-later)
```

## Configuration

See [.env.example](.env.example). Key settings:

| Variable | Purpose |
|---|---|
| `PUBLIC_URL` | The URL people reach this instance at |
| `BETTER_AUTH_SECRET` | Long random string (`openssl rand -base64 32`) |
| `DATABASE_PATH` | SQLite file (default `./data/laurels.db`) |
| `GITHUB_CLIENT_ID` / `_SECRET`, `GOOGLE_CLIENT_ID` / `_SECRET` | Optional social sign-in |
| `LAURELS_BADGE` | `on` or `off`: the "Made with Laurels" badge |
| `TRUST_PROXY` | How many reverse proxies of yours sit in front (`1` for one, `2` for a CDN plus a proxy), so rate limits use the real client IP |
| `ENCRYPTION_KEY` | Another long random string, used only to encrypt the keys people save (recommended) |
| `S3_*` | Optional photo and video uploads: see [storage docs](docs/self-hosting/storage.md) |
| `VIDEO_UPLOAD_CAP` | Uploaded videos per account in the server's storage (default 0: no limit) |
| `WAITLIST`, `ADMIN_EMAILS` | `WAITLIST=on` before launch: the home page takes waitlist sign-ups, and only admins and people you invite can make an account. `ADMIN_EMAILS` (comma-separated) run the server from `/app/admin`. Nobody can sign up with an admin address: make the admin account with `pnpm --filter @laurels/web create-admin --email you@example.com` (add `--d1 laurels --config wrangler.toml` on Cloudflare). Run it again to reset the password. Admin accounts see only the admin panel; use another account for your own projects |
| `OPERATOR_NAME`, `CONTACT_EMAIL`, `HOSTING_COMPANY` | Who runs the server. Setting the first two turns on the `/privacy` and `/terms` pages; read them first, they must be true for your server |
| `EMAIL_*`, `EMAIL_MONTHLY_CAP` | Optional server email sender, and emails per account per month through it (default 50; at most 10 in an account's first week) |
| `EMAIL_JOB_INTERVAL` | Seconds between runs of the email job on Node (default 300, at least 10) |
| `TRUSTED_ORIGINS` | Other addresses allowed to sign in and make changes, comma-separated (for example `http://localhost:3100` when `PUBLIC_URL` is a tunnel) |
| `WEBHOOKS_ALLOW_PRIVATE` | Set to `1` only when testing on your own machine: lets webhooks and a project's own storage use local addresses |

## License

- The app (`apps/web`, `apps/dashboard`), and anything not listed below, is **AGPL-3.0**: see [LICENSE](LICENSE).
- The widget and shared packages (`packages/*`) and the browser extension (`apps/extension`) are **MIT**, so they're safe to embed anywhere.
- The WordPress plugin (`plugins/wordpress`) is **GPL-2.0-or-later**.

Each of those folders has its own `LICENSE` file.

"Laurels" and the laurel logo are trademarks of the project. Forks are welcome under the license, but please use a different name.

Contributions: sign off your commits (`git commit -s`) under the [Developer Certificate of Origin](https://developercertificate.org/).
