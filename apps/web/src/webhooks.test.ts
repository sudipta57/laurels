import { describe, expect, it } from "vitest";
import { hmacHex } from "./secrets.ts";
import { newWebhookSecret, signedHeaders, webhookUrlProblem } from "./webhooks.ts";

describe("webhookUrlProblem", () => {
  it("allows public https addresses", () => {
    expect(webhookUrlProblem("https://hooks.zapier.com/hooks/catch/1/abc/", false)).toBeNull();
    expect(webhookUrlProblem("https://hook.eu1.make.com/xyz", false)).toBeNull();
  });

  it("blocks plain http, private and local addresses, and passwords in the address", () => {
    for (const url of [
      "http://example.com/hook",
      "https://localhost/hook",
      "https://app.localhost/x",
      "https://printer.local/x",
      "https://db.internal/x",
      "https://intranet/x",
      "https://127.0.0.1/x",
      "https://10.0.0.5/x",
      "https://172.20.1.1/x",
      "https://192.168.1.1/x",
      "https://169.254.169.254/latest/meta-data",
      "https://100.64.0.1/x",
      "https://[::1]/x",
      "https://user:pass@example.com/x",
      "not a url",
    ]) {
      expect(webhookUrlProblem(url, false), url).not.toBeNull();
    }
  });

  it("lets local testing use http and private addresses when allowed", () => {
    expect(webhookUrlProblem("http://localhost:4000/hook", true)).toBeNull();
    expect(webhookUrlProblem("ftp://example.com", true)).not.toBeNull();
  });
});

describe("signing", () => {
  it("signs the timestamp and body like Stripe does", async () => {
    const secret = newWebhookSecret();
    expect(secret).toMatch(/^lwhsec_[A-Za-z0-9_-]{40,}$/);
    const h = await signedHeaders(secret, '{"a":1}', "ping", Date.parse("2026-12-21T00:00:00Z"));
    const t = Math.floor(Date.parse("2026-12-21T00:00:00Z") / 1000);
    expect(h["Laurels-Signature"]).toBe(`t=${t},v1=${await hmacHex(secret, `${t}.{"a":1}`)}`);
    expect(h["Laurels-Event"]).toBe("ping");
  });
});
