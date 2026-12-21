import { describe, expect, it } from "vitest";
import { formSettingsSchema, importRowSchema, projectSettingsSchema, slugSchema, submissionSchema, wallSettingsSchema } from "./schemas.ts";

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

describe("form settings", () => {
  it("fills sensible defaults for every new option", () => {
    const f = formSettingsSchema.parse({});
    expect(f.privateFeedback).toMatchObject({ enabled: true, below: 3 });
    expect(f.welcome.enabled).toBe(false);
    expect(f.questions).toEqual([]);
    expect(f.fields).toMatchObject({ role: true, company: true, photo: true, website: false });
    expect(f.consent).toBe("simple");
    expect(f).toMatchObject({ autoApprove: false, paused: false, confirmationEmail: false, autoTags: [] });
  });

  it("allows at most five extra questions", () => {
    const q = (i: number) => ({ id: `q${i}`, prompt: `Question ${i}` });
    expect(formSettingsSchema.safeParse({ questions: [1, 2, 3, 4, 5].map(q) }).success).toBe(true);
    expect(formSettingsSchema.safeParse({ questions: [1, 2, 3, 4, 5, 6].map(q) }).success).toBe(false);
  });
});

describe("submission extras", () => {
  const ok = { authorName: "A", text: "Great stuff", consent: true };
  it("cleans X handles and checks links", () => {
    const s = submissionSchema.parse({ ...ok, authorX: "https://x.com/jack", authorWebsite: "https://acme.test", authorLinkedin: "https://www.linkedin.com/in/someone" });
    expect(s).toMatchObject({ authorX: "jack", authorWebsite: "https://acme.test", share: "public" });
    expect(submissionSchema.parse({ ...ok, authorX: "@jack" }).authorX).toBe("jack");
    expect(submissionSchema.safeParse({ ...ok, authorWebsite: "javascript:alert(1)" }).success).toBe(false);
    expect(submissionSchema.safeParse({ ...ok, authorLinkedin: "https://evil.test/in/x" }).success).toBe(false);
    expect(submissionSchema.safeParse({ ...ok, authorX: "not a handle!" }).success).toBe(false);
  });
});

describe("wall and widget settings", () => {
  it("keeps old saved walls working and fills the new options", () => {
    const w = wallSettingsSchema.parse({ layout: "carousel", theme: "dark" });
    expect(w).toMatchObject({ layout: "carousel", theme: "dark", showSource: true, showHighlights: true, gravatar: false });
    expect(w).toMatchObject({ pick: "auto", tags: [], forms: [], minRating: 0, media: "all", ids: [], limit: 0 });
  });

  it("accepts the new templates and rejects unknown ones", () => {
    for (const layout of ["marquee", "hero", "list", "quotes", "badge", "avatars", "logos", "toast"]) {
      expect(wallSettingsSchema.safeParse({ layout }).success).toBe(true);
    }
    expect(wallSettingsSchema.safeParse({ layout: "spiral" }).success).toBe(false);
  });

  it("allows up to 20 widgets with their own ids", () => {
    const w = (id: string) => ({ id, name: `Widget ${id}`, layout: "badge" });
    expect(projectSettingsSchema.parse({ widgets: [w("a"), w("b")] }).widgets[1]).toMatchObject({ id: "b", layout: "badge", pick: "auto" });
    expect(projectSettingsSchema.safeParse({ widgets: [w("a"), w("a")] }).success).toBe(false);
    expect(projectSettingsSchema.safeParse({ widgets: [{ ...w("a"), name: " " }] }).success).toBe(false);
    expect(projectSettingsSchema.safeParse({ widgets: Array.from({ length: 21 }, (_, i) => w(`w${i}`)) }).success).toBe(false);
  });
});
