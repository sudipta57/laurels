# Connections: bring your own services

Laurels works without any paid service. In each project, **Connections** (admins only) lets you connect your own, for more room, your own email domain, or to keep files in your own account.

| Service | Without your own | With your own |
|---|---|---|
| [Photo and video uploads](storage.md) | The server's storage, if it has one. On the hosted version: 5 uploaded videos per account, photos unlimited. YouTube and Loom links are always unlimited. | Your own S3-compatible bucket (Cloudflare R2, Amazon S3…): unlimited, and the files stay in your account. |
| [Email](email.md) | The server's sender, if it has one: 50 emails a month per account by default. | Your own Resend or Amazon SES sender: no monthly limit, from your own domain. |
| Stripe | Set up under **Sale emails**: Laurels only receives a webhook, never your Stripe keys. | |
| AI | Use your own AI app (Claude, ChatGPT, Cursor…) with the [Laurels connector](../integrations/mcp.md). | AI features inside Laurels will use your own key; they come later. |

## How keys are kept

- Keys are encrypted before they're saved (AES-GCM, with the server's `ENCRYPTION_KEY`), and never sent back to the browser: the dashboard only shows the last four characters of an access key ID.
- Deleting a project, or your account, deletes its keys.
- Disconnecting goes back to the server's service. Files already in your bucket stay there and keep showing.

## Self-hosting

Self-hosters can set the server's own storage and email with environment variables (`S3_*`, `EMAIL_*`; see [.env.example](../../.env.example)). Projects can still connect their own, and **Connections** shows which one is in use. `VIDEO_UPLOAD_CAP` limits videos in the server's storage per account (no limit by default), and `EMAIL_MONTHLY_CAP` limits emails through the server's sender (50 by default, and at most 10 in an account's first week).
