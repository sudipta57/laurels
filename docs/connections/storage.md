# Connect your own storage

Photos and recorded videos from your collection forms can go to your own bucket instead of the server's storage. Then there's no limit on uploaded videos, and the files are yours.

Open your project → **Connections** → **Connect your own bucket**.

## What Laurels needs

Any S3-compatible storage works, as long as it has:

1. **An S3 endpoint and a bucket**, for example `https://<account-id>.r2.cloudflarestorage.com` and `acme-testimonials`.
2. **An access key that can read and write files in that bucket** (an access key ID and its secret).
3. **A public address** where files in the bucket can be seen, for example `https://media.your-domain.com`. Walls show photos and videos from there.
4. **A CORS rule** that lets your collection form upload straight from the browser. The dashboard shows the exact rule for your Laurels address; it looks like this:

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

Before saving, Laurels checks all of this: it writes a small test file with your keys, reads it back from the public address, asks the bucket whether the form may upload (CORS), and deletes the test file. If something's missing, it says which step to fix.

## Cloudflare R2

R2 doesn't charge for people watching your videos, which suits testimonials.

1. In Cloudflare, open **R2 object storage** and create a bucket.
2. Open the bucket's **Settings**. Under **Custom Domains**, choose **Add** and connect a domain of yours (it has to be on Cloudflare). Its address is your **public address**. The **Public Development URL** (`r2.dev`) works for trying it out, but Cloudflare limits its traffic and says it's for development only.
3. Still in **Settings**, under **CORS Policy**, choose **Add CORS policy**, switch to the **JSON** tab, paste the rule from the dashboard, and save.
4. Back on **R2 object storage**, next to **API Tokens** choose **Manage**, and create an Account API token with **Object Read & Write**, limited to this bucket. Copy the **Access Key ID** and **Secret Access Key** (Cloudflare shows the secret only once).
5. In Laurels, enter:
   - S3 endpoint: `https://<account-id>.r2.cloudflarestorage.com` (buckets in a jurisdiction use its own endpoint, such as `https://<account-id>.eu.r2.cloudflarestorage.com`)
   - Bucket: its name
   - Region: `auto`
   - The access key ID, the secret, and the public address

## Amazon S3

1. Create a bucket in the region you want, for example `eu-west-1`.
2. Let people see its files: in the bucket's **Permissions**, edit **Block public access** to allow public bucket policies, then add a bucket policy that allows `s3:GetObject` on `arn:aws:s3:::<bucket>/*`. Or put CloudFront in front of the bucket and use its address.
3. In **Permissions → Cross-origin resource sharing (CORS)**, paste the rule from the dashboard.
4. In IAM, create a user with a policy allowing `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `arn:aws:s3:::<bucket>/*`, and create an access key for it.
5. In Laurels, enter:
   - S3 endpoint: `https://s3.<region>.amazonaws.com`
   - Region: the region's code, like `eu-west-1`
   - Public address: `https://<bucket>.s3.<region>.amazonaws.com`, or your CloudFront address

## Other S3-compatible storage

Backblaze B2, DigitalOcean Spaces, Wasabi, MinIO and others work the same way if they support signed upload links, public reading and CORS rules. Set up the bucket with their documentation, using the rule above; Laurels' check tells you if anything is missing.

## When the check fails

| Check | What to do |
|---|---|
| Laurels can't save files | Check the endpoint, the bucket name, and that the key may write to this bucket. |
| Files can't be seen at the public address | Turn on public access (a custom domain or `r2.dev` on R2, a bucket policy on S3) and use that address, without the bucket name at the end unless your provider needs it. |
| The form can't upload | Add the CORS rule shown in the dashboard. Its `AllowedOrigins` must be your Laurels address exactly, with no path. |

## Good to know

- Uploads go straight from the person's browser to your bucket; they never pass through the Laurels server. Laurels keeps only each file's address.
- Videos are up to 90 seconds and 30 MB; photos are shrunk in the browser and at most 2 MB.
- **Check again** in Connections re-runs the check, for example after changing the bucket's settings.
- Disconnecting doesn't touch your bucket: files already there keep showing on your walls. New uploads go to the server's storage again (or stop, if it has none).
