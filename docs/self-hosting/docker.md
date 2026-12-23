# Self-host with Docker

Laurels runs as one small container with SQLite. Your data lives in one file on a volume.

## Quick start

```bash
git clone https://github.com/sudipta57/laurels.git
cd laurels
cp .env.example .env
```

Edit `.env`:

- `PUBLIC_URL`: the address people will use, e.g. `https://reviews.example.com`
- `BETTER_AUTH_SECRET`: a long random string (`openssl rand -base64 32`).
- `ENCRYPTION_KEY`: another one, used only to encrypt the keys people save (their email, storage and Stripe keys). Keep it safe: if it's lost, those keys have to be entered again. Without it, Laurels encrypts them with `BETTER_AUTH_SECRET`; adding it later is fine, and saved keys move over to it on their own.

Then:

```bash
docker compose up -d
```

Open `PUBLIC_URL/app/` and create your account.

## Behind a reverse proxy

Put Caddy, Nginx or Traefik in front for HTTPS, forward to port 3000, and set `TRUST_PROXY=1` so rate limits see real visitor IPs (`2` if a CDN such as Cloudflare also sits in front of that proxy). Laurels counts from the right of `X-Forwarded-For`, so visitors can't make up their own address.

Caddy example:

```
reviews.example.com {
  reverse_proxy localhost:3000
}
```

## Backups

Everything is in the `laurels-data` volume (`/data/laurels.db`). Back it up with:

```bash
docker compose exec laurels node -e "require('better-sqlite3')('/data/laurels.db').backup('/data/backup.db').then(()=>console.log('ok'))"
docker compose cp laurels:/data/backup.db ./laurels-backup.db
```

## Optional features

- Photo and video uploads: [storage.md](storage.md)
- Sale emails: set `EMAIL_PROVIDER`, `EMAIL_FROM` and the provider key in `.env`. Set `EMAIL_MONTHLY_CAP=0` for no limit on your own server.
- GitHub/Google sign-in: set the `*_CLIENT_ID` and `*_CLIENT_SECRET` values. The callback URL is `PUBLIC_URL/api/auth/callback/github` (or `/google`).

## Updating

```bash
git pull
docker compose up -d --build
```

Database migrations run automatically on start.
