import { describe, expect, it } from "vitest";
import { applyMapping, detectExport, guessMapping, oldToolVideoColumns, parseCsv } from "./csv.ts";
import { importRowSchema } from "./schemas.ts";

describe("parseCsv", () => {
  it("handles quotes, commas and newlines inside fields", () => {
    const csv = 'name,text\r\n"Doe, Jane","She said ""wow""\nand left"\r\nBob,Hi\n';
    expect(parseCsv(csv)).toEqual([
      ["name", "text"],
      ["Doe, Jane", 'She said "wow"\nand left'],
      ["Bob", "Hi"],
    ]);
  });

  it("drops a BOM and blank lines", () => {
    expect(parseCsv("﻿a,b\n\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps empty trailing fields", () => {
    expect(parseCsv("a,b,c\n1,,\n")).toEqual([
      ["a", "b", "c"],
      ["1", "", ""],
    ]);
  });
});

describe("guessMapping", () => {
  it("matches common export headers", () => {
    const m = guessMapping(["Customer Name", "Email", "Job Title", "Company", "Testimonial", "Rating", "Avatar URL", "Date"]);
    expect(m).toMatchObject({
      authorName: 0,
      authorEmail: 1,
      authorRole: 2,
      authorCompany: 3,
      text: 4,
      rating: 5,
      authorAvatarUrl: 6,
      createdAt: 7,
      videoUrl: null,
    });
  });

  it("maps each column once", () => {
    const m = guessMapping(["name", "name"]);
    expect(m.authorName).toBe(0);
  });
});

describe("applyMapping", () => {
  it("builds rows and skips empty cells", () => {
    const rows = applyMapping([["Ann", " Great tool ", ""]], {
      ...guessMapping(["name", "text", "rating"]),
    });
    expect(rows).toEqual([{ authorName: "Ann", text: "Great tool" }]);
  });
});

describe("switching from another tool", () => {
  // Column names from each tool's help pages, plus the usual ones around them.
  const senja = ["name", "email", "tagline", "company", "avatar", "text", "rating", "date", "tags", "url", "attachments", "video_mp4_url"];
  const testimonialTo = ["name", "email", "text", "rating", "submittedAt", "videoURL", "videoURLNote", "source", "consentGiven", "consentMode"];

  it("recognises Senja and Testimonial.to exports by their columns", () => {
    expect(detectExport(senja)).toBe("senja");
    expect(detectExport(testimonialTo)).toBe("testimonialto");
    expect(detectExport(["name", "text", "rating"])).toBeNull();
  });

  it("maps tags and consent, and finds the old tool's video columns", () => {
    const m = guessMapping(testimonialTo);
    expect(m.consent).toBe(8);
    expect(m.createdAt).toBe(4);
    expect(guessMapping(senja)).toMatchObject({ authorRole: 2, tags: 8, authorAvatarUrl: 4 });
    expect(oldToolVideoColumns(senja, "senja")).toEqual([11]);
    expect(oldToolVideoColumns(testimonialTo, "testimonialto")).toEqual([5]);
  });
});

describe("importRowSchema extras", () => {
  const row = { authorName: "Ana", text: "Great" };
  it("splits tags and reads only a clear yes or no as consent", () => {
    expect(importRowSchema.parse({ ...row, tags: "launch, pricing;launch|" }).tags).toEqual(["launch", "pricing"]);
    expect(importRowSchema.parse({ ...row, tags: " " }).tags).toBeUndefined();
    expect(importRowSchema.parse({ ...row, consent: "FALSE" }).consent).toBe(false);
    expect(importRowSchema.parse({ ...row, consent: "yes" }).consent).toBe(true);
    expect(importRowSchema.parse({ ...row, consent: "maybe" }).consent).toBeUndefined();
  });
});
