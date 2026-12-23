import { describe, expect, it, vi } from "vitest";
import { loadConfig, settingUrl } from "./config.ts";

const S3 = {
  S3_ENDPOINT: "https://abc.r2.cloudflarestorage.com",
  S3_BUCKET: "laurels-media",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "secret",
  S3_PUBLIC_URL: "https://pub-123.r2.dev",
};

describe("settingUrl", () => {
  it("tidies an address typed into a setting", () => {
    expect(settingUrl("https://abc.r2.cloudflarestorage.com/")).toBe("https://abc.r2.cloudflarestorage.com");
    expect(settingUrl("  abc.r2.cloudflarestorage.com ")).toBe("https://abc.r2.cloudflarestorage.com");
    expect(settingUrl('"https://pub-123.r2.dev"')).toBe("https://pub-123.r2.dev");
    expect(settingUrl("http://localhost:9000")).toBe("http://localhost:9000");
  });

  it("refuses what isn't a web address", () => {
    expect(settingUrl("https://bad host")).toBeNull();
    expect(settingUrl("ftp://files.example.com")).toBeNull();
    expect(settingUrl("")).toBeNull();
  });
});

describe("storage settings", () => {
  it("are used as given, tidied", () => {
    const s = loadConfig({ ...S3, S3_ENDPOINT: "abc.r2.cloudflarestorage.com/", S3_BUCKET: " laurels-media " }).storage;
    expect(s).toMatchObject({ endpoint: "https://abc.r2.cloudflarestorage.com", bucket: "laurels-media", region: "auto", publicUrl: "https://pub-123.r2.dev" });
  });

  it("turn uploads off, with a clear log, when an address is unusable (rather than failing every upload)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(loadConfig({ ...S3, S3_PUBLIC_URL: "https://pub 123.r2.dev" }).storage).toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("S3_PUBLIC_URL"));
    error.mockRestore();
  });

  it("are off when one is missing", () => {
    expect(loadConfig({ ...S3, S3_BUCKET: "  " }).storage).toBeUndefined();
  });
});
