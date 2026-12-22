# Try Laurels with demo data

## Start

```bash
pnpm install
pnpm demo
```

Open **http://localhost:3100/app/** and sign in:

| Who | Email | Password |
| --- | --- | --- |
| Owner | `demo@laurels.test` | `laurels-demo` |
| Teammate (editor) | `sam@laurels.test` | `laurels-demo` |

- Every `pnpm demo` starts fresh, so try anything. Ctrl+C stops it.
- Emails (invites, password resets, "Ask by email") print in that terminal instead of being sent.
- The demo uses its own database (`apps/web/data/demo.db`), never your real one.

**What's inside:** *Paperplane*, a made-up invoicing app, with 16 testimonials: 4 new, 9 on the wall, 1 hidden and 2 private feedback. It also has a second form, two widgets, a teammate, an invite waiting for an answer and two months of numbers. There's a small second project, *Kiteboard*.

## A 15-minute tour

1. **Inbox.** Approve a new testimonial, then press Undo. Mark one as a favourite. Select a few words in a quote and press **Highlight**. Add tags. Tick two boxes to act on both at once. Open **Private feedback** to see low ratings that never reach the wall.
2. **Be a customer.** Open the form at http://localhost:3100/c/paperplane, give 5 stars and send it, then switch back to the dashboard's tab: it slides into the Inbox on its own, no reload. Send it again with 2 stars to see the private feedback page. The second form is at `/c/paperplane/onboarding`.
3. **Wall & widgets.** Switch templates and watch the preview change, then copy the embed code. Look at the two widgets: *Homepage carousel* (4 stars and up) and *Pricing page badge*. Open the public wall at http://localhost:3100/w/paperplane.
4. **Collect & share.** Edit the form: welcome page, extra question, private feedback. Below it are Slack and Discord alerts and webhooks.
5. **Ask and import.** In the Inbox, **Ask by email** sends a request to a few people (it prints in the terminal). **Import** brings in testimonials from a CSV file or a link. **Share** on any card makes an image for social media.
6. **Numbers.** Form visits, responses and wall views, for each form and widget, over 7, 30 or 90 days.
7. **Team.** Sam is an editor and Riley's invite is waiting. Sign in as Sam in a private window: editors can approve testimonials but can't change the team or settings.
8. **Settings and Account.** Rename or delete the project. On the Account page: your name, password, API keys and deleting your account. Sign out and try **Forgot password?**: the reset link prints in the terminal.
9. **Phone view.** Make the window narrow, or use your browser's device mode: the menu moves to tabs along the bottom.

## Not in the demo (needs setup)

- **Recorded videos and photo uploads** need storage: [docs/connections/storage.md](docs/connections/storage.md).
- **Real emails** need an email provider: [docs/connections/email.md](docs/connections/email.md).
- **Sale emails** (ask for a testimonial after a sale) need a Stripe account, on the Sale emails tab.
- **AI apps (MCP)** and **webhooks**: [docs/integrations](docs/integrations). The browser extension is in `apps/extension`, the WordPress plugin in `plugins/wordpress`.
