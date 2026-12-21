import { describe, expect, it } from "vitest";
import { importRowSchema, slugSchema, submissionSchema } from "./schemas.ts";

describe("importRowSchema", () => {
  it("keeps good data and quietly drops bad optional fields", () => {
    const row = importRowSchema.parse({
      authorName: " Ann ",
      text: "Great",
      authorEmail: "not-an-email",
      authorAvatarUrl: "http://insecure.example/a.png",
      rating: "4.6",
      createdAt: "2026-02-03",
    });
    expect(row).toMatchObject({ authorName: "Ann", text: "Great", rating: 5, createdAt: new Date("2026-02-03").toISOString() });
    expect(row.authorEmail).toBeUndefined();
    expect(row.authorAvatarUrl).toBeUndefined();
  });

  it("drops dates in the future", () => {
    expect(importRowSchema.parse({ authorName: "A", text: "B", createdAt: "2999-01-01" }).createdAt).toBeUndefined();
  });

  it("requires a name and text", () => {
    expect(importRowSchema.safeParse({ authorName: "", text: "x" }).success).toBe(false);
    expect(importRowSchema.safeParse({ authorName: "A" }).success).toBe(false);
  });
});

describe("slugSchema", () => {
  it("normalises and rejects reserved or bad names", () => {
    expect(slugSchema.parse(" Acme-Notes ")).toBe("acme-notes");
    expect(slugSchema.safeParse("api").success).toBe(false);
    expect(slugSchema.safeParse("a").success).toBe(false);
    expect(slugSchema.safeParse("-bad-").success).toBe(false);
  });
});

describe("submissionSchema", () => {
  it("requires consent", () => {
    expect(submissionSchema.safeParse({ authorName: "A", text: "Nice one", consent: false }).success).toBe(false);
    expect(submissionSchema.safeParse({ authorName: "A", text: "Nice one", consent: true }).success).toBe(true);
  });
});
