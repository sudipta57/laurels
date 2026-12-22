# Photo and video uploads

Uploads are optional. Without storage, the collection form still works (text, rating and YouTube/Loom links); the video recorder and photo picker simply don't appear.

These settings are the server's own storage, for every project. Each project can also connect its own bucket in **Connections** ([guide](../connections/storage.md)); then its uploads go there instead. `VIDEO_UPLOAD_CAP` limits how many videos each account can keep in the server's storage (0, the default, means no limit); photos and links don't count.

Any S3-compatible storage works: Cloudflare R2 (recommended: no fees for viewers watching), AWS S3, MinIO, Backblaze B2 and others.

## How it works

1. The customer records a video (up to 90 seconds, 720p) or picks a photo. Photos are shrunk to 256 px in the browser.
2. The server hands out a one-time upload link, valid for 10 minutes, that only accepts that exact file size and type.
3. The browser uploads straight to your bucket, so videos never pass through the Laurels server.
4. When the form is sent, the server checks the file is really there and within limits (videos ≤ 30 MB, photos ≤ 2 MB).

## Settings

```
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_BUCKET=laurels
S3_REGION=auto
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_URL=https://media.your-domain.com
```

`S3_PUBLIC_URL` is where files can be read publicly. Walls load photos and videos from there.

## Cloudflare R2

1. In Cloudflare, open **R2 object storage** and create a bucket. Next to **API Tokens** choose **Manage**, and create a token with **Object Read & Write** on that bucket. Use its access key ID and secret.
2. Make the bucket readable: in its **Settings**, add a domain under **Custom Domains** (recommended), or enable the **Public Development URL** (`r2.dev`, rate-limited, for development). Use that address as `S3_PUBLIC_URL`.
3. Allow uploads from your Laurels address: in **Settings → CORS Policy**, choose **Add CORS policy**, then the **JSON** tab:

```json
[
  {
    "AllowedOrigins": ["https://your-laurels-address.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

## Local development (MinIO)

```bash
docker compose -f docker-compose.dev.yml up -d
node scripts/setup-minio.mjs   # creates a public-read bucket and prints the S3_* settings
```

## Good to know

- An upload link that isn't used, or a video recorded but never sent, can leave an unused file in the bucket. A lifecycle rule that deletes files older than a day *that aren't referenced* isn't possible in plain S3, so a cleanup job is planned. Unused files are small (videos average ~10–20 MB).
- Costs on R2 at 1,000 active users are about $1 a month (see plan.md, section 9).
