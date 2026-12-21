import { afterEach, describe, expect, it, vi } from "vitest";
import { formatFrom, resendSender, sesSender, testimonialRequestEmail } from "./email.ts";

afterEach(() => vi.unstubAllGlobals());

const msg = { from: "a@laurels.test", to: "b@example.test", subject: "Hi", html: "<p>Hi</p>", text: "Hi", headers: { "List-Unsubscribe": "<https://x/u/1>" } };

describe("senders", () => {
  it("calls Resend with the message", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => ((seen = { url, init }), new Response("{}")));
    expect(await resendSender("re_123").send(msg)).toEqual({ ok: true });
    expect(seen!.url).toBe("https://api.resend.com/emails");
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer re_123");
    expect(JSON.parse(String(seen!.init.body))).toMatchObject({ to: ["b@example.test"], headers: msg.headers });
  });

  it("reports Resend errors", async () => {
    vi.stubGlobal("fetch", async () => new Response("domain not verified", { status: 403 }));
    expect(await resendSender("re_123").send(msg)).toEqual({ ok: false, error: "Resend 403: domain not verified" });
  });

  it("signs SES v2 requests", async () => {
    let req: Request | null = null;
    vi.stubGlobal("fetch", async (input: Request) => ((req = input), new Response("{}")));
    expect(await sesSender({ region: "us-east-1", accessKeyId: "AKID", secretAccessKey: "secret" }).send(msg)).toEqual({ ok: true });
    expect(req!.url).toBe("https://email.us-east-1.amazonaws.com/v2/email/outbound-emails");
    expect(req!.headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/us-east-1\/ses\/aws4_request/);
    const body = JSON.parse(await req!.text());
    expect(body.Destination.ToAddresses).toEqual(["b@example.test"]);
    expect(body.Content.Simple.Headers).toEqual([{ Name: "List-Unsubscribe", Value: "<https://x/u/1>" }]);
  });
});

describe("templates", () => {
  it("escapes owner text and marks reminders", () => {
    const e = testimonialRequestEmail({
      projectName: "Acme <script>",
      firstName: "Ana",
      subject: "Quick favour?",
      message: "Thanks!\n<b>bold</b>",
      link: "https://laurels.test/c/acme?r=1",
      unsubscribeUrl: "https://laurels.test/u/1",
      reminder: true,
    });
    expect(e.subject).toBe("Reminder: Quick favour?");
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;b&gt;bold&lt;/b&gt;");
    expect(e.text).toContain("Hi Ana,");
    expect(e.text).toContain("https://laurels.test/u/1");
  });

  it("formats a safe From header", () => {
    expect(formatFrom('Ana "the" <Maker>\r\nBcc: x', "hi@acme.test")).toBe('"Ana the MakerBcc: x" <hi@acme.test>');
    expect(formatFrom("", "hi@acme.test")).toBe("hi@acme.test");
  });
});
