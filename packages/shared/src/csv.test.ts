import { describe, expect, it } from "vitest";
import { applyMapping, guessMapping, parseCsv } from "./csv.ts";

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
