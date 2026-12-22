import { describe, expect, it } from "vitest";
import { emailConnectionSchema, maskKey, storageConnectionSchema, storageCorsRules } from "./connections.ts";

describe("storage connection", () => {
  const ok = {
    endpoint: "https://abc.r2.cloudflarestorage.com/",
    bucket: "acme-testimonials",
    accessKeyId: "0123456789abcdef",
    secretAccessKey: "s3cr3t",
    publicUrl: "https://pub-1.r2.dev/",
  };
  it("trims trailing slashes, defaults the region and keeps an empty secret as 'unchanged'", () => {
    const v = storageConnectionSchema.parse({ ...ok, secretAccessKey: "" });
    expect(v).toMatchObject({ endpoint: "https://abc.r2.cloudflarestorage.com", publicUrl: "https://pub-1.r2.dev", region: "auto" });
    expect(v.secretAccessKey).toBeUndefined();
  });
  it("rejects bad buckets and addresses", () => {
    expect(storageConnectionSchema.safeParse({ ...ok, bucket: "Acme_Bucket" }).success).toBe(false);
    expect(storageConnectionSchema.safeParse({ ...ok, endpoint: "abc.r2.cloudflarestorage.com" }).success).toBe(false);
    expect(storageConnectionSchema.safeParse({ ...ok, publicUrl: "ftp://x.test" }).success).toBe(false);
  });
});

describe("email connection", () => {
  it("takes Resend or SES", () => {
    expect(emailConnectionSchema.parse({ provider: "resend", from: "hi@acme.test", apiKey: "re_1234567890ab" })).toMatchObject({ provider: "resend" });
    expect(emailConnectionSchema.safeParse({ provider: "resend", from: "hi@acme.test", apiKey: "sk_nope_1234567" }).success).toBe(false);
    expect(emailConnectionSchema.parse({ provider: "resend", from: "hi@acme.test", apiKey: "" })).not.toHaveProperty("apiKey", "");
    const ses = emailConnectionSchema.parse({ provider: "ses", from: "hi@acme.test", region: "eu-west-1", accessKeyId: "AKIAABCDEFGHIJKLMNOP", secretAccessKey: "x".repeat(40) });
    expect(ses).toMatchObject({ provider: "ses", region: "eu-west-1" });
    expect(emailConnectionSchema.safeParse({ provider: "ses", from: "hi@acme.test", region: "Ireland", accessKeyId: "AKIAABCDEFGHIJKLMNOP" }).success).toBe(false);
  });
});

describe("helpers", () => {
  it("masks keys and builds the CORS rule", () => {
    expect(maskKey("re_1234567890abcd")).toBe("••••abcd");
    expect(maskKey("short")).toBe("••••");
    expect(storageCorsRules("https://laurels.test")[0]!.AllowedOrigins).toEqual(["https://laurels.test"]);
  });
});
