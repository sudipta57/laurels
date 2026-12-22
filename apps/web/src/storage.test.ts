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

  it("deletes with a signed request; a file already gone is fine, a refusal is not", async () => {
    const seen: Request[] = [];
    const answering = (status: number) =>
      createS3Storage(
        { endpoint: "https://s3.test", bucket: "b", region: "auto", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret", publicUrl: "https://pub.test" },
        (async (input: RequestInfo | URL, init?: RequestInit) => {
          seen.push(input instanceof Request ? input : new Request(input, init));
          return new Response(null, { status });
        }) as typeof fetch,
      );
    await answering(204).delete("p1/photo/a b.jpg");
    expect(seen[0]!.method).toBe("DELETE");
    expect(seen[0]!.url).toBe("https://s3.test/b/p1/photo/a%20b.jpg");
    expect(seen[0]!.headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 /);
    await expect(answering(404).delete("p1/photo/x.jpg")).resolves.toBeUndefined();
    await expect(answering(403).delete("p1/photo/x.jpg")).rejects.toThrow("403");
  });
});
