# 🌿 Laurels

**Open-source testimonial wall. Free forever, no caps, your data.**

Collect testimonials with one link, approve the best ones, and show them on your site with one snippet, as a public page, or as a static HTML file that search engines can read.

> Status: early development (V1 core). See [plan.md](plan.md) for the roadmap.

## What works today

- **Collection link** (`/c/<slug>`): customers leave text, a star rating, a YouTube/Loom video link, name, role and company. Works without JavaScript, with spam protection (honeypot and rate limit).
- **Inbox**: approve, hide, favourite, tag, delete.
- **Wall**: grid, carousel or single card; light or dark; accent colour; live preview.
- **Public wall page** (`/w/<slug>`): server-rendered, so search engines can index it.
- **Embed widget** (`/widget.js`, under 1 KB): renders inside Shadow DOM, so your site's CSS can't break it.
- **Notion / iframe embed** (`/w/<slug>/embed`).
- **Static export**: download your wall as plain HTML or JSON.
- **Sign-in**: email and password, plus GitHub and Google when configured.
- **Video recording and photos** (optional): customers record up to 90 seconds in the browser; files go straight to your S3-compatible storage (R2, S3, MinIO). See [docs/self-hosting/storage.md](docs/self-hosting/storage.md).
- **Imports**: paste an X post link (read automatically), LinkedIn/Product Hunt quotes, or a CSV export from another tool.
- **Alerts**: Slack and Discord messages for new testimonials.
- **Browser extension**: right-click any praise on the web to save it ([apps/extension](apps/extension)).
- **WordPress plugin**: `[laurels wall="your-slug"]` ([plugins/wordpress](plugins/wordpress)).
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

## Development

```bash
pnpm dev
```

- Server: http://localhost:3000 (public pages and API, restarts on change)
- Dashboard: http://localhost:5173/app/ (Vite, hot reload, proxies the API)

After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a migration. Migrations run automatically on start.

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
packages/
  db/           Drizzle schema and SQLite migrations                       (MIT)
  shared/       Validation and the wall renderer used everywhere           (MIT)
  widget/       Embed script                                               (MIT)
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
| `TRUST_PROXY` | Set to `1` behind a reverse proxy, so rate limits use the real client IP |
| `S3_*` | Optional photo and video uploads: see [storage docs](docs/self-hosting/storage.md) |

## License

- The app (`apps/web`, `apps/dashboard`) is **AGPL-3.0**.
- The widget and shared packages (`packages/*`) are **MIT**, so they're safe to embed anywhere.

"Laurels" and the laurel logo are trademarks of the project. Forks are welcome under the license, but please use a different name.

Contributions: sign off your commits (`git commit -s`) under the [Developer Certificate of Origin](https://developercertificate.org/).
