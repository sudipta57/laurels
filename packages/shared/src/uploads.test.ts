import { describe, expect, it } from "vitest";
import { isSafeMediaUrl, isVideoFileUrl, uploadKeyPattern } from "./uploads.ts";

describe("uploadKeyPattern", () => {
  const pid = "eb989c6e-cb9c-4b91-b935-2b9c4d5b9fcf";
  it("accepts this project's keys only", () => {
    const re = uploadKeyPattern(pid, "video");
    expect(re.test(`${pid}/video/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.webm`)).toBe(true);
    expect(re.test(`other/video/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.webm`)).toBe(false);
    expect(re.test(`${pid}/photo/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.jpg`)).toBe(false);
    expect(re.test(`${pid}/video/../../secret.webm`)).toBe(false);
    expect(re.test(`${pid}/video/0d6f6c1e-4c2b-4f7a-9a59-6a2e2f8f3c11.exe`)).toBe(false);
  });
});

describe("media URLs", () => {
  it("allows https, and http only on localhost", () => {
    expect(isSafeMediaUrl("https://cdn.example/a.jpg")).toBe(true);
    expect(isSafeMediaUrl("http://localhost:9000/b/a.jpg")).toBe(true);
    expect(isSafeMediaUrl("http://cdn.example/a.jpg")).toBe(false);
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
  });
  it("spots playable video files", () => {
    expect(isVideoFileUrl("https://cdn.example/p/video/x.mp4")).toBe(true);
    expect(isVideoFileUrl("https://cdn.example/p/video/x.webm?v=1")).toBe(true);
    expect(isVideoFileUrl("https://youtu.be/abc")).toBe(false);
  });
});
