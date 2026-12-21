import { describe, expect, it } from "vitest";
import { createS3Storage } from "./storage.ts";

const storage = createS3Storage({
  endpoint: "https://acct.r2.cloudflarestorage.com",
  bucket: "laurels",
  region: "auto",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
  publicUrl: "https://media.example.com/",
});

describe("S3 storage", () => {
  it("presigns a PUT pinned to the file's size and type", async () => {
    const url = new URL(await storage.presignPut("p1/video/abc.webm", "video/webm", 12345, 300));
    expect(url.origin + url.pathname).toBe("https://acct.r2.cloudflarestorage.com/laurels/p1/video/abc.webm");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("builds public URLs", () => {
    expect(storage.publicUrl("p1/photo/a.jpg")).toBe("https://media.example.com/p1/photo/a.jpg");
  });
});
