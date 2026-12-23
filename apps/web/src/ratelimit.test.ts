import { describe, expect, it } from "vitest";
import { createRateLimiter, forwardedClientIp } from "./ratelimit.ts";

describe("rate limiter", () => {
  it("allows up to the limit per key", () => {
    const allow = createRateLimiter(2, 60_000);
    expect([allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, false, true]);
  });

  it("never remembers more than its cap of keys", () => {
    const allow = createRateLimiter(1, 60_000, 100);
    for (let i = 0; i < 1000; i++) allow(`ip-${i}`);
    // The newest are still limited; the oldest were forgotten to make room.
    expect(allow("ip-999")).toBe(false);
    expect(allow("ip-0")).toBe(true);
  });
});

describe("visitor IP behind a proxy", () => {
  it("counts from the right, so a made-up first entry is ignored", () => {
    expect(forwardedClientIp("6.6.6.6, 203.0.113.7", 1)).toBe("203.0.113.7");
    expect(forwardedClientIp("6.6.6.6, 203.0.113.7, 10.0.0.2", 2)).toBe("203.0.113.7");
    expect(forwardedClientIp("203.0.113.7", 2)).toBe("203.0.113.7");
  });

  it("is off without TRUST_PROXY or a header", () => {
    expect(forwardedClientIp("203.0.113.7", 0)).toBeNull();
    expect(forwardedClientIp(undefined, 1)).toBeNull();
    expect(forwardedClientIp(" , ", 1)).toBeNull();
  });
});
