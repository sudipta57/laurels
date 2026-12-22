import { z } from "zod";

/** The most people one "ask by email" request reaches. */
export const ASK_LIMIT = 50;
/** Days before the one reminder, when it's on. */
export const ASK_REMINDER_DAYS = 5;
/** Someone asked (or sent a sale email) this recently isn't asked again. */
export const ASK_AGAIN_AFTER_DAYS = 7;

/** The last email the team wrote, so the next one starts from it. */
export const askSettingsSchema = z.object({
  subject: z.string().trim().min(1, "Write a subject").max(120).default("Quick favour? 🙏"),
  message: z
    .string()
    .trim()
    .min(1, "Write a short message")
    .max(1500)
    .default("Thanks for being a customer! If we've helped you, would you share a few words about it? It takes a minute and helps us a lot."),
  /** Which form the link opens: "main" or one of the project's other forms. */
  form: z.string().regex(/^[a-z0-9]{1,16}$/).default("main"),
  /** One reminder, a few days later, unless they've answered or unsubscribed. */
  reminder: z.boolean().default(true),
});
export type AskSettings = z.infer<typeof askSettingsSchema>;

export const askPersonSchema = z.object({
  email: z
    .string()
    .trim()
    .max(200)
    .pipe(z.email("That isn't an email address"))
    .transform((v) => v.toLowerCase()),
  name: z
    .string()
    .trim()
    .max(80)
    .nullish()
    .transform((v) => v || null),
});
export type AskPerson = z.infer<typeof askPersonSchema>;

export const askSchema = askSettingsSchema.extend({
  people: z.array(askPersonSchema).min(1, "Add at least one email address").max(ASK_LIMIT, `${ASK_LIMIT} people at a time at most`),
});
export type AskInput = z.infer<typeof askSchema>;

const EMAIL = /[^\s<>,;"'()[\]]+@[^\s<>,;"'()[\]]+\.[^\s<>,;"'()[\]]+/g;
const VALID = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Lines like "name,email" from a spreadsheet's first row. */
const HEADER = /^(?:[\s,;\t]|name|names|full name|first name|last name|email|emails|e-mail|address)+$/i;

/**
 * Reads people from pasted text: one per line (or separated by ";"), as "Ana <ana@x.com>",
 * "Ana, ana@x.com", "ana@x.com Ana" or a bare address. Several bare addresses on a line work too.
 * Addresses come back lowercased and once each; lines with no address are returned as invalid.
 */
export function parseRecipients(input: string): { people: AskPerson[]; invalid: string[] } {
  const people: AskPerson[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  const add = (email: string, name: string | null) => {
    const e = email.toLowerCase();
    if (!VALID.test(e)) {
      invalid.push(email);
      return;
    }
    if (seen.has(e)) return;
    seen.add(e);
    people.push({ email: e, name: name ? name.slice(0, 80) : null });
  };
  const nameAround = (chunk: string, email: string) => {
    const rest = chunk.replace(`<${email}>`, " ").replace(email, " ");
    const name = rest.replace(/["'<>()[\]]/g, " ").replace(/^[\s,;:\t-]+|[\s,;:\t-]+$/g, "").replace(/\s+/g, " ");
    return name || null;
  };
  // match() with a global pattern always starts from the beginning.
  const emailsIn = (s: string) => s.match(EMAIL) ?? [];
  const parseChunk = (chunk: string) => {
    const found = emailsIn(chunk);
    if (found.length === 0) {
      invalid.push(chunk);
      return;
    }
    if (found.length === 1) return add(found[0]!, nameAround(chunk, found[0]!));
    // Several addresses: split on commas so each keeps its name ("Ana <a@x.com>, Ben <b@x.com>").
    const pieces = chunk.split(",");
    if (pieces.every((p) => emailsIn(p).length <= 1)) {
      for (const p of pieces) {
        const one = emailsIn(p)[0];
        if (one) add(one, nameAround(p, one));
      }
      return;
    }
    for (const e of found) add(e, null);
  };
  for (const raw of input.split(/[\n;]/)) {
    const chunk = raw.trim();
    if (!chunk) continue;
    if (!chunk.includes("@")) {
      if (!HEADER.test(chunk)) invalid.push(chunk);
      continue;
    }
    parseChunk(chunk);
  }
  return { people, invalid };
}
