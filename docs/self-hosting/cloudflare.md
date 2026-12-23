# Deploy to Cloudflare Workers

This is how the hosted version runs: Workers for the app, D1 for the database, R2 for uploads, and a cron trigger for sale emails. The free tiers cover a small instance; the Workers Paid plan (about $5 a month) is recommended for production because password hashing needs more CPU time than the free plan allows.

## 1. Build

```bash
pnpm install
pnpm build
```

## 2. Create the database

```bash
cd apps/web
npx wrangler login
npx wrangler d1 create laurels
```

Copy the `database_id` it prints into `apps/web/wrangler.toml`.

## 3. Configure

In `wrangler.toml`, set `PUBLIC_URL` under `[vars]` to your Worker's address or custom domain.

`VIDEO_UPLOAD_CAP` under `[vars]` is how many videos each account may upload to your storage (`"0"` means no limit). If other people sign up on your instance, set a small number (the hosted version uses `"5"`): after that, people connect their own bucket in Connections, or share a YouTube or Loom link. Photos aren't limited.

Set secrets:

```bash
npx wrangler secret put BETTER_AUTH_SECRET     # openssl rand -base64 32
npx wrangler secret put ENCRYPTION_KEY         # another one, only for saved keys
# Optional:
npx wrangler secret put S3_ENDPOINT            # https://<account-id>.r2.cloudflarestorage.com
npx wrangler secret put S3_BUCKET
npx wrangler secret put S3_ACCESS_KEY_ID
npx wrangler secret put S3_SECRET_ACCESS_KEY
npx wrangler secret put S3_PUBLIC_URL
npx wrangler secret put EMAIL_PROVIDER         # resend
npx wrangler secret put EMAIL_FROM             # Laurels <hello@your-domain.com>
npx wrangler secret put RESEND_API_KEY
```

R2 setup (bucket, public access, CORS) is in [storage.md](storage.md).

## 4. Deploy

```bash
pnpm deploy:worker
```

This uploads the dashboard and widget as static assets, applies database migrations to D1, and deploys the Worker.

## Local development with the Workers runtime

```bash
cd apps/web
echo 'BETTER_AUTH_SECRET=dev-secret-dev-secret-dev-secret-123' > .dev.vars
pnpm dev:worker            # http://localhost:8787
curl "http://localhost:8787/__scheduled?cron=*/10+*+*+*+*"   # run the email job once (with --test-scheduled)
```

## Known limits

- Rate limits are kept in memory per Worker instance, so they're looser on Workers than on one Node server. A shared limiter (Durable Objects or the Rate Limiting binding) is planned.
