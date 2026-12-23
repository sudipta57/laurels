# Threat model: Laurels
<!-- threat-model-format: 1 -->

_DRAFT written by an AI agent from the code on 2026-12-23. No owner has read it yet. Statements marked `(assumed)` are guesses the owner should correct._

## System
Laurels is an open-source testimonial wall: people collect testimonials through a link, the team approves them, and the approved ones show on a public page or in an embed on other sites.

- A Hono web server (`apps/web`) serves the API, public pages, the MCP endpoint for AI apps and the email job. A React dashboard (`apps/dashboard`) is served at `/app`.
- It runs on Node with SQLite (self-hosted, Docker) or on Cloudflare Workers with D1 (the hosted version, `(assumed)` multi-tenant: many unrelated teams share one deployment).
- Uploaded photos and videos go straight from the browser to an S3-compatible bucket by presigned link. Email goes out through the server's sender or a project's own Resend or SES key.
- Also shipped: an embed script (`packages/widget`), a Chrome extension (`apps/extension`), a WordPress plugin (`plugins/wordpress`) and shared code (`packages/shared`, `packages/db`).
- Does not ship: tests (`*.test.ts`, `apps/web/tests`), the demo (`apps/web/src/demo.ts`), `scripts/`, `docs/`, `plan.md`, `HANDOFF.md`, `research/`.

## Principals
- P1 Anonymous visitor: anyone on the internet. Controls: every field of the public collection form, upload requests, query strings on public pages and the widget API, unsubscribe and webhook requests. Trusted for: reading what a project chooses to publish; submitting one testimonial. Nothing else.
- P2 Signed-in user with no role in a project: has an account. Controls: any request to the authenticated API with another project's or testimonial's id. Trusted for: their own projects and account only.
- P3 Viewer / P4 Editor / P5 Admin of a project: invited team members. Controls: API calls inside the projects they joined. Trusted for: what the role allows (viewer reads; editor changes testimonials, walls, forms, imports; admin also the team, alerts, sale emails, connections, webhooks).
- P6 Project owner: the person who created it. Trusted for: everything in their projects, including deleting them. Controls the keys they save (bucket, email sender, Stripe secret, webhook addresses).
- P7 AI app acting for a user: Claude, ChatGPT, Cursor and others that sign in through OAuth or an API key. Controls: MCP tool calls. Trusted for: what the signed-in user may do, minus deleting.
- P8 Operator of the server: sets environment variables and secrets. Trusted for: everything.
- P9 Third-party service (Stripe, Resend, SES, Apple, OAuth providers, the owner's bucket): `(assumed)` honest but its responses are untrusted data.
- P10 Owner's own end customers: their words appear in testimonials. Controls: text, names, links and files they submit, which then render on the owner's website.

## Assets
- A1 Private data: email addresses of people who gave testimonials, private feedback (never public), unapproved and hidden testimonials, form answers, and the "no consent" ones.
- A2 Saved keys: project bucket keys, Resend and SES keys, Stripe webhook secrets, webhook signing secrets, App Store keys (never stored), API keys, OAuth tokens, session cookies.
- A3 Integrity of the public wall: only approved, consenting testimonials show, anonymous ones never show a name, company or photo, and the content cannot run script on the owner's site.
- A4 Isolation between projects and between accounts on the hosted version.
- A5 Availability of the shared hosted deployment and the owner's sending quota (50 emails a month through the server's sender) and storage quota.
- A6 The owner's reputation: spam or abuse sent from Laurels' email domain.

## Wanted
- W1 One project's or account's private data (A1) read or changed by someone without a role in it, through any route, the MCP endpoint, the widget API or a share link. Where: S3, S4, S1, S2. Why: it is a multi-tenant product.
- W2 A visitor or a low role doing what only a higher role may (a viewer approving, an editor reading keys or inviting people). Where: S3. Why: roles are the main control.
- W3 Script or markup from a testimonial, name, link or imported review running on a wall, embed, share page, dashboard or email. Where: S2, S10, S6. Why: walls are embedded on other people's sites.
- W4 Private feedback, unapproved testimonials, `kind = feedback` rows, emails or anonymous identities appearing on public pages, exports, share images, the widget API, webhooks to the wrong place or MCP output. Where: S2, S5, S4. Why: consent and promise to customers.
- W5 The server fetching an address an attacker chose that reaches internal services or cloud metadata (SSRF), or sending secrets to such an address. Where: S5. Why: webhooks, imports, bucket checks and OAuth client metadata take addresses from users.
- W6 Saved keys or secrets exposed in a response, log, email or error, or stored without encryption. Where: S7. Why: bring-your-own-key is a selling point.
- W7 Forged or replayed requests accepted as Stripe, Resend or unsubscribe calls, or sign-in, reset-password, invitation or OAuth flows bypassed. Where: S6, S4.
- W8 An uploaded or imported file or link that lets one project delete or overwrite another project's stored files. Where: S1, S11.
- W9 Unauthenticated or low-role abuse that exhausts the hosted deployment, sends email at the owner's cost, or fills storage past the caps. Where: S1, S3, S6. `(assumed)`

## Not wanted
(none yet: an empty list is correct for a first version; the owner adds entries when reports are closed as not actionable)

## Validation
- V1 A finding names the principal, the request (method, path, relevant body or query), the handler and the line where the missing control should be, and the concrete result (whose data, what change).
- V2 For anything about roles or isolation, show the two accounts or projects involved and which check (`requireProject`, `requireTestimonial`, or the filter in `loadWall`) is missing on the path.
- V3 Rate limits on Workers are per instance, not global (a known and documented limit). Count a missing limit as a finding only when the effect is a real cost or a lockout, not merely "more requests than expected".
- V4 Tests run with `pnpm test` (Vitest); `makeTestApp()` in `apps/web/src/test/harness.ts` builds an in-memory app with sign-up and project helpers. The unit review does not run code.

## Surfaces
### S1 Public collection form and uploads
- paths: `apps/web/src/routes/public.tsx`, `apps/web/src/views/collect.tsx`, `apps/web/public/assets/collect.js`, `packages/shared/src/uploads.ts`, `packages/shared/src/schemas.ts`, `apps/web/src/storage.ts`, `apps/web/src/ratelimit.ts`
- reached by: P1, P10
- input: JSON/form fields of a testimonial (name, email, text, rating, links, answers, handles), a honeypot field, upload requests (type, size, project, kind), query strings (`?form=`, `?r=`).
- invariants:
  - I1 A submission is stored for the project named by the slug, with `submissionSchema` limits, and a filled honeypot or a rate-limit hit drops it. Enforced: `apps/web/src/routes/public.tsx` `submitForm`, `apps/web/src/ratelimit.ts` `createRateLimiter`.
  - I2 A paused form refuses new submissions. Enforced: `submitForm`.
  - I3 Upload links are only issued for the project's own prefix and are tied to the exact content type and size. Enforced: `apps/web/src/storage.ts` `createS3Storage`, `packages/shared/src/uploads.ts` `uploadKeyPattern`.
  - I4 The reward code shows only for `?r=` of a testimonial created in the last two hours. Enforced: `apps/web/src/routes/public.tsx` thanks route.
- sinks: the database, the bucket, outgoing email queue, webhooks and Slack/Discord alerts.

### S2 Public wall, single testimonial, embed and widget API
- paths: `apps/web/src/routes/public.tsx`, `apps/web/src/views/wall.tsx`, `apps/web/src/data.ts`, `packages/shared/src/render.ts`, `packages/shared/src/select.ts`, `packages/shared/src/rich-results.ts`, `packages/widget/src/**`
- reached by: P1
- input: slug, widget id, testimonial id, `?widget=`, `?testimonial=`, `?float=`; and stored testimonial text, names, links and highlights authored by P10.
- invariants:
  - I5 Only approved testimonials of kind `testimonial` are returned for a wall, a single page or the widget API. Enforced: `apps/web/src/data.ts` `loadWall`, `loadTestimonial`.
  - I6 Anonymous testimonials never show name, company, links or photo to the public. Enforced: `apps/web/src/data.ts` `toPublic`.
  - I7 Every stored value is escaped before it is put into HTML, and links are limited to http/https. Enforced: `packages/shared/src/render.ts` `escapeHtml`.
  - I8 The README image is served with a locked-down Content-Security-Policy. Enforced: `apps/web/src/routes/public.tsx` `/w/:slug/readme.svg`.
- sinks: HTML, SVG and JSON responses; JSON-LD in `<head>`; the widget's DOM insertion in other sites' pages.

### S3 Authenticated dashboard API
- paths: `apps/web/src/routes/api.ts`, `apps/web/src/access.ts`, `apps/web/src/routes/members.ts`, `apps/web/src/routes/ask.ts`, `apps/web/src/routes/imports.ts`, `apps/web/src/routes/connections.ts`, `apps/web/src/routes/webhooks.ts`, `apps/web/src/routes/sales.tsx`, `apps/web/src/routes/aiapps.ts`, `apps/web/src/routes/appstore.ts`, `apps/web/src/alerts.ts`, `apps/web/src/apikeys.ts`
- reached by: P2, P3, P4, P5, P6, P7
- input: JSON bodies and path ids (project, testimonial, member, key, webhook), query filters, bulk id lists, CSV and pasted text.
- invariants:
  - I9 Every route finds its project or testimonial through `requireProject` or `requireTestimonial`, with the right minimum role, before it reads or writes. Enforced: `apps/web/src/access.ts` `requireProject`, `requireTestimonial`.
  - I10 Cross-site form posts are refused. Enforced: `apps/web/src/app.ts` `csrf({ origin: config.trustedOrigins })`.
  - I11 Bulk actions ignore ids that belong to other projects. Enforced: `apps/web/src/routes/api.ts` bulk route.
  - I12 Only the invited address can accept an invitation, once. Enforced: `apps/web/src/routes/members.ts` accept route.
  - I13 Ask-by-email skips unsubscribed people, people who already answered and anyone asked in the last 7 days, and respects the monthly cap. Enforced: `apps/web/src/routes/ask.ts`, `apps/web/src/sales.ts`.
- sinks: database writes, outgoing email, outgoing HTTP, deleting stored files.

### S4 Sign-in, sessions, API keys, MCP and the OAuth server for AI apps
- paths: `apps/web/src/auth.ts`, `apps/web/src/mcp.ts`, `apps/web/src/apikeys.ts`, `apps/web/src/routes/aiapps.ts`, `apps/web/src/routes/api.ts`, `apps/dashboard/src/AuthPage.tsx`, `apps/dashboard/src/ConsentPage.tsx`
- reached by: P1, P2, P7
- input: credentials, reset and invite tokens, `Authorization: Bearer lw_…`, OAuth requests (authorize, token, dynamic registration, client metadata documents), MCP tool arguments.
- invariants:
  - I14 MCP tools call the REST API as the signed-in user, so roles and validation apply; no delete tool exists and email addresses are never returned. Enforced: `apps/web/src/mcp.ts` (the `INTERNAL_USER` call path).
  - I15 An OAuth access token works only while the person still has a consent row for that app; disconnecting revokes the app's tokens. Enforced: `apps/web/src/mcp.ts`, `apps/web/src/routes/aiapps.ts`.
  - I16 A password reset signs out every device; deleting an account removes its projects, keys, memberships and sessions. Enforced: `apps/web/src/auth.ts`.
  - I17 API keys are stored as a SHA-256 hash and shown once. Enforced: `apps/web/src/apikeys.ts` `hashKey`.
- sinks: session creation, token issue, MCP actions on a user's projects.

### S5 Outgoing requests to addresses users supply
- paths: `apps/web/src/webhooks.ts`, `apps/web/src/routes/webhooks.ts`, `apps/web/src/routes/imports.ts`, `apps/web/src/routes/connections.ts`, `apps/web/src/storage.ts`, `apps/web/src/appstore.ts`, `apps/web/src/alerts.ts`, `apps/web/src/auth.ts`, `packages/shared/src/links.ts`
- reached by: P5, P6, P4 (imports), P1 (OAuth client metadata)
- input: webhook URLs, X post links and review links, a bucket address and public address, Slack/Discord alert URLs, OAuth client metadata URLs.
- invariants:
  - I18 Webhooks and bucket addresses must be public https; private and local addresses are refused unless `WEBHOOKS_ALLOW_PRIVATE=1`; no redirects are followed. Enforced: `apps/web/src/webhooks.ts` `webhookUrlProblem`. Known limit: a hostname that resolves to a private address is not caught on Node.
  - I19 Webhook bodies are signed with a per-webhook secret (`Laurels-Signature: t=…,v1=…`). Enforced: `apps/web/src/webhooks.ts` `signedHeaders`.
- sinks: server-side `fetch` to the address, data sent in the body or headers.

### S6 Inbound calls from other services, and email
- paths: `apps/web/src/routes/sales.tsx`, `apps/web/src/stripe.ts`, `apps/web/src/sales.ts`, `apps/web/src/email.ts`
- reached by: P1, P9
- input: Stripe webhook bodies and headers, unsubscribe ids, email content built from stored text.
- invariants:
  - I20 A Stripe webhook is accepted only with a valid `Stripe-Signature` made with that project's secret, and replays outside the time window fail. Enforced: `apps/web/src/stripe.ts` `verifyStripeSignature`, `apps/web/src/secrets.ts` `safeEqual`.
  - I21 An unsubscribe link needs a button press (POST), because mail scanners open links. Enforced: `apps/web/src/routes/sales.tsx` `/u/:id`.
  - I22 HTML in emails escapes stored values. Enforced: `apps/web/src/email.ts`.
- sinks: sending mail, queue rows, project data created from a sale.

### S7 Saved secrets
- paths: `apps/web/src/secrets.ts`, `apps/web/src/connections.ts`, `apps/web/src/routes/connections.ts`, `apps/web/src/config.ts`
- reached by: P5, P6, P8
- input: keys typed in the dashboard; `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`.
- invariants:
  - I23 Secrets are stored sealed with `ENCRYPTION_KEY` (`v2:`), never sent back to the browser, and removed with the project or account. Enforced: `apps/web/src/secrets.ts` `createSecretBox`, `apps/web/src/connections.ts`.
  - I24 Only project admins may change a connection or see its details (bucket, addresses, key ID); editors see only which kind is connected. Responses carry no secrets. Enforced: `apps/web/src/routes/connections.ts`.
- sinks: database, API responses, logs.

### S8 Stored files and their deletion
- paths: `apps/web/src/media.ts`, `apps/web/src/storage.ts`
- reached by: P4, P5, P6 (delete), P8
- input: a testimonial's stored photo or video address.
- invariants:
  - I25 Only a file whose key matches the project's own upload pattern is deleted. Enforced: `packages/shared/src/uploads.ts` `uploadKeyPattern`, `apps/web/src/media.ts`.

### S9 Dashboard front end
- paths: `apps/dashboard/src/**`
- reached by: P2–P7 (the signed-in browser); P10 (their text appears here)
- input: server responses holding P10-authored text, URLs and file names; address-bar parameters.
- invariants:
  - I26 Stored text is rendered as text (React escaping), never as HTML, and links open safely. The one `dangerouslySetInnerHTML` is the fixed logo markup. Enforced: `apps/dashboard/src/Logo.tsx` is its only use.
  - I27 Image cards are drawn on a canvas from approved text only; the file name carries no personal name for anonymous testimonials. Enforced: `apps/dashboard/src/shareCard.ts`.

### S10 Browser extension
- paths: `apps/extension/src/**`
- reached by: P1 (any web page the user visits), P6
- input: page text a user selects; an API key kept in extension storage.
- invariants:
  - I28 The extension sends the selected text and page address only to the configured Laurels address, with the user's API key, and only when the user acts. Enforced: `apps/extension/src/save.ts`.

### S11 WordPress plugin
- paths: `plugins/wordpress/laurels/**`
- reached by: P1 (site visitors), WordPress site admins
- input: shortcode attributes (`wall`, `widget`); the Laurels address setting.
- invariants:
  - I29 Shortcode attributes are escaped before output. Enforced: `plugins/wordpress/laurels/laurels.php` (`esc_attr`, `esc_url`).

## Global invariants
- G1 Every database query that reads or writes project data is scoped to a project the caller may reach, or to public approved data. Enforced: `apps/web/src/access.ts`, `apps/web/src/data.ts`.
- G2 Secrets and email addresses never appear in logs, URLs, error bodies or public responses. `(assumed)`
- G3 Same-site requests only change state; the few exceptions (`/webhooks/`, `/u/`, `/api/auth/oauth2/`) authenticate by signature or by the OAuth server's own rules. Enforced: `apps/web/src/app.ts` `skipCsrf`.
