# Webhooks: Zapier, Make and your own code

Laurels can post every new testimonial to a URL you choose. Use it to add testimonials to a spreadsheet, a CRM or a Notion page, or to thank customers from your own tools.

Set it up in the dashboard: **Collect & share → Webhooks**. Each project can have up to 5 webhooks.

## Events

| Event | When |
|---|---|
| `testimonial.created` | Someone sends a collection form: a testimonial, or private feedback after a low rating. `testimonial.kind` tells them apart (`"testimonial"` or `"feedback"`). |
| `testimonial.approved` | A testimonial is approved in the inbox, or arrives already approved because the form approves automatically. |
| `ping` | You pressed **Send a test**. It carries a made-up testimonial. |

Imports (CSV files, links, the browser extension) send nothing, so a big import can't flood your automations.

## Zapier

1. Make a Zap. For the trigger, pick **Webhooks by Zapier → Catch Hook** and copy the URL Zapier gives you.
2. In Laurels, paste it as a new webhook and press **Send a test**.
3. Back in Zapier, test the trigger: it finds the test. Pick fields such as `testimonial.authorName`, `testimonial.text` and `testimonial.rating` in later steps.

## Make

1. Make a scenario that starts with **Webhooks → Custom webhook**, add a webhook and copy its address.
2. In Laurels, paste it as a new webhook and press **Send a test**, so Make learns the data's shape.

## What arrives

A `POST` with a JSON body:

```json
{
  "id": "evt_6f1c…",
  "type": "testimonial.created",
  "createdAt": "2026-12-21T18:04:11.000Z",
  "project": { "id": "…", "name": "Acme Notes", "slug": "acme-notes", "wallUrl": "https://laurels.codewithsudipta.com/w/acme-notes" },
  "testimonial": {
    "id": "…",
    "kind": "testimonial",
    "status": "pending",
    "authorName": "Ana Lee",
    "authorEmail": "ana@example.com",
    "authorRole": "CTO",
    "authorCompany": "Brightly",
    "text": "We moved every testimonial over in an afternoon.",
    "rating": 5,
    "videoUrl": null,
    "tags": [],
    "answers": [],
    "anonymous": false,
    "rewarded": false,
    "createdAt": "2026-12-21T18:04:10.512Z"
  }
}
```

The testimonial has the same fields as your inbox, **including the person's email and private feedback**, so only send it to services you trust. Anonymous testimonials keep the real name here (`anonymous: true` tells you not to show it).

Headers:

- `Laurels-Event`: the event type.
- `Laurels-Signature`: `t=<unix seconds>,v1=<signature>` (see below).

Answer with any `2xx` status. Laurels waits up to 10 seconds, doesn't follow redirects, and tries once more after a network error, a `429` or a `5xx`. The dashboard shows how the last delivery went.

## Check the signature (your own code)

When you add a webhook, Laurels shows its signing secret once. The signature is an HMAC-SHA256, in hex, of the timestamp, a dot and the raw request body, keyed with that secret. Check it before trusting a request, and reject old timestamps to stop replays:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function isFromLaurels(rawBody, header, secret, toleranceSeconds = 300) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (!m) return false;
  const [, t, sig] = m;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));
}
```

Use the raw body exactly as received: parsing and re-serialising the JSON changes it.

## Allowed addresses

Webhook URLs must be public `https://` addresses. Local and private addresses (`localhost`, `*.local`, `10.x`, `192.168.x`, `169.254.x` and the like) are refused, so nobody can use a hosted Laurels to reach machines on its own network.

If you self-host and want to test against a local receiver, start the server with `WEBHOOKS_ALLOW_PRIVATE=1`. Don't turn it on for a server other people use.
