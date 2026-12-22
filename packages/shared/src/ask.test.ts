import { describe, expect, it } from "vitest";
import { askSchema, parseRecipients } from "./ask.ts";

describe("parseRecipients", () => {
  it("reads names and addresses in the usual shapes", () => {
    const { people, invalid } = parseRecipients(
      ["Ana Lima <Ana@Example.test>", "Ben Ode, ben@example.test", "cy@example.test Cy Park", "dee@example.test", '"Lima, Eve" <eve@example.test>', "Fay\tfay@example.test"].join("\n"),
    );
    expect(people).toEqual([
      { email: "ana@example.test", name: "Ana Lima" },
      { email: "ben@example.test", name: "Ben Ode" },
      { email: "cy@example.test", name: "Cy Park" },
      { email: "dee@example.test", name: null },
      { email: "eve@example.test", name: "Lima, Eve" },
      { email: "fay@example.test", name: "Fay" },
    ]);
    expect(invalid).toEqual([]);
  });

  it("splits several on one line, by commas, semicolons or spaces", () => {
    expect(parseRecipients("a@x.test, b@x.test; c@x.test").people.map((p) => p.email)).toEqual(["a@x.test", "b@x.test", "c@x.test"]);
    expect(parseRecipients("Ana <a@x.test>, Ben <b@x.test>").people).toEqual([
      { email: "a@x.test", name: "Ana" },
      { email: "b@x.test", name: "Ben" },
    ]);
    expect(parseRecipients("a@x.test b@x.test").people.map((p) => p.email)).toEqual(["a@x.test", "b@x.test"]);
  });

  it("keeps each address once, skips a header row and reports lines with no address", () => {
    const { people, invalid } = parseRecipients("name,email\nAna, a@x.test\nA@X.test\n\nsomeone without an address\nbad@nodot");
    expect(people).toEqual([{ email: "a@x.test", name: "Ana" }]);
    expect(invalid).toEqual(["someone without an address", "bad@nodot"]);
  });
});

describe("askSchema", () => {
  it("lowercases addresses and fills in the defaults", () => {
    const parsed = askSchema.parse({ people: [{ email: " Ana@Example.test ", name: "" }] });
    expect(parsed.people).toEqual([{ email: "ana@example.test", name: null }]);
    expect(parsed.form).toBe("main");
    expect(parsed.reminder).toBe(true);
    expect(parsed.subject.length).toBeGreaterThan(0);
  });

  it("refuses bad addresses, nobody, and more than 50 people", () => {
    expect(askSchema.safeParse({ people: [{ email: "nope" }] }).success).toBe(false);
    expect(askSchema.safeParse({ people: [] }).success).toBe(false);
    expect(askSchema.safeParse({ people: Array.from({ length: 51 }, (_, i) => ({ email: `p${i}@x.test` })) }).success).toBe(false);
  });
});
