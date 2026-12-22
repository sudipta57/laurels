import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { createSecretBox } from "./secrets.ts";

const AUTH = "auth-secret-auth-secret-auth-secret";
const KEY = "encryption-key-encryption-key-0123456789";

describe("secret box", () => {
  it("seals with ENCRYPTION_KEY when set, and still opens values sealed with the sign-in secret", async () => {
    const old = createSecretBox(AUTH);
    const sealedOld = await old.seal("re_old");
    expect(sealedOld.startsWith("v1:")).toBe(true);

    const box = createSecretBox(AUTH, KEY);
    const sealed = await box.seal("re_new");
    expect(sealed.startsWith("v2:")).toBe(true);
    expect(await box.open(sealed)).toBe("re_new");
    expect(await box.open(sealedOld)).toBe("re_old");
    expect(box.stale(sealedOld)).toBe(true);
    expect(box.stale(sealed)).toBe(false);
    expect(box.stale(null)).toBe(false);
  });

  it("can't open v2 values without the key, or with another one", async () => {
    const sealed = await createSecretBox(AUTH, KEY).seal("secret");
    expect(await createSecretBox(AUTH).open(sealed)).toBeNull();
    expect(await createSecretBox(AUTH, KEY.replace("0", "1")).open(sealed)).toBeNull();
    expect(createSecretBox(AUTH).stale(sealed)).toBe(true);
  });

  it("doesn't change the sign-in secret's role: sealing without a key stays v1", async () => {
    const box = createSecretBox(AUTH);
    expect(box.current).toBe("v1");
    expect(await box.open(await box.seal("x"))).toBe("x");
  });
});

describe("ENCRYPTION_KEY in the config", () => {
  const base = { PUBLIC_URL: "https://reviews.example.com", BETTER_AUTH_SECRET: AUTH };
  it("must be long and different from the sign-in secret", () => {
    expect(() => loadConfig({ ...base, ENCRYPTION_KEY: "short" })).toThrow(/32 characters/);
    expect(() => loadConfig({ ...base, ENCRYPTION_KEY: AUTH + AUTH })).not.toThrow();
    expect(() => loadConfig({ ...base, BETTER_AUTH_SECRET: KEY, ENCRYPTION_KEY: KEY })).toThrow(/different/);
    expect(loadConfig({ ...base, ENCRYPTION_KEY: ` ${KEY} ` }).encryptionKey).toBe(KEY);
  });

  it("reads the video upload cap, with no limit by default", () => {
    expect(loadConfig({ ...base, ENCRYPTION_KEY: KEY }).videoUploadCap).toBe(0);
    expect(loadConfig({ ...base, ENCRYPTION_KEY: KEY, VIDEO_UPLOAD_CAP: "5" }).videoUploadCap).toBe(5);
    expect(loadConfig({ ...base, ENCRYPTION_KEY: KEY, VIDEO_UPLOAD_CAP: "-3" }).videoUploadCap).toBe(0);
  });
});
