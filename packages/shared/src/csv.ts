/** RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes, CRLF. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export const IMPORT_FIELDS = [
  "authorName",
  "authorEmail",
  "authorRole",
  "authorCompany",
  "authorAvatarUrl",
  "text",
  "rating",
  "videoUrl",
  "sourceUrl",
  "createdAt",
  "tags",
  "consent",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Header names seen in common exports, compared after lower-casing and dropping non-letters. */
const ALIASES: Record<ImportField, string[]> = {
  authorName: ["name", "fullname", "authorname", "customername", "author", "reviewername", "username", "customer"],
  authorEmail: ["email", "emailaddress", "authoremail", "customeremail"],
  authorRole: ["title", "role", "jobtitle", "position", "tagline", "authortitle", "customertitle", "headline"],
  authorCompany: ["company", "companyname", "organization", "organisation", "authorcompany", "customercompany"],
  authorAvatarUrl: ["avatar", "avatarurl", "image", "imageurl", "photo", "photourl", "picture", "profileimage", "customeravatar", "authoravatar"],
  text: ["text", "testimonial", "testimonialtext", "review", "reviewtext", "content", "message", "body", "feedback", "comment", "quote"],
  rating: ["rating", "stars", "score", "starrating"],
  videoUrl: ["video", "videourl", "videolink"],
  sourceUrl: ["url", "sourceurl", "link", "source", "permalink", "tweeturl"],
  createdAt: ["date", "createdat", "created", "submittedat", "submitted", "timestamp", "reviewdate"],
  tags: ["tags", "tag", "labels", "label"],
  consent: ["consentgiven", "consent", "permission", "canshare", "shareconsent"],
};

const normalise = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

export type ImportMapping = Record<ImportField, number | null>;

/** Guesses which column holds which field. */
export function guessMapping(headers: string[]): ImportMapping {
  const norm = headers.map(normalise);
  const used = new Set<number>();
  const mapping = {} as ImportMapping;
  for (const field of IMPORT_FIELDS) {
    let found: number | null = null;
    for (const alias of ALIASES[field]) {
      const idx = norm.findIndex((h, i) => h === alias && !used.has(i));
      if (idx !== -1) {
        found = idx;
        break;
      }
    }
    if (found !== null) used.add(found);
    mapping[field] = found;
  }
  return mapping;
}

export type ImportRowInput = Partial<Record<ImportField, string>>;

/** Testimonial tools whose CSV exports we recognise, to help people switch. */
export const SWITCH_SOURCES = {
  senja: { name: "Senja", videoColumns: ["videompurl"] },
  testimonialto: { name: "Testimonial.to", videoColumns: ["videourl"] },
} as const;
export type SwitchSource = keyof typeof SWITCH_SOURCES;

/** Which tool a CSV export came from, by its column names. */
export function detectExport(headers: string[]): SwitchSource | null {
  const h = new Set(headers.map(normalise));
  if (h.has("videompurl") || (h.has("attachments") && h.has("tagline"))) return "senja";
  if (h.has("videourlnote") || h.has("consentgiven") || h.has("consentmode")) return "testimonialto";
  return null;
}

/**
 * Columns holding the old tool's video links. Those links stop working (Testimonial.to's
 * expire after a day and may not be used for hosting; Senja's end with the account), so
 * they're never imported. Counted, so people know how many videos to download first.
 */
export function oldToolVideoColumns(headers: string[], source: SwitchSource): number[] {
  const wanted = new Set<string>(SWITCH_SOURCES[source].videoColumns);
  return headers.map((x, i) => (wanted.has(normalise(x)) ? i : -1)).filter((i) => i >= 0);
}

/** Turns parsed CSV into raw rows using a mapping. Validation happens with importRowSchema. */
export function applyMapping(rows: string[][], mapping: ImportMapping): ImportRowInput[] {
  return rows.map((r) => {
    const out: ImportRowInput = {};
    for (const field of IMPORT_FIELDS) {
      const idx = mapping[field];
      const value = idx === null ? undefined : r[idx]?.trim();
      if (value) out[field] = value;
    }
    return out;
  });
}

/**
 * A CSV file's text, whatever its encoding: Google Play's report files are UTF-16 with a
 * byte-order mark, most others UTF-8.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

/** A review's title leading into its words, the way app stores show them. */
export function joinReviewTitle(title: string | null | undefined, body: string | null | undefined): string {
  const t = title?.trim() ?? "";
  const b = body?.trim() ?? "";
  if (!t) return b;
  if (!b) return t;
  if (b.toLowerCase().startsWith(t.toLowerCase())) return b;
  return `${/[.!?…]$/.test(t) ? t : `${t}.`} ${b}`;
}

/** What Google Play reviewers are called: its reports don't include their names. */
export const GOOGLE_PLAY_REVIEWER = "Google Play user";

/** Whether a CSV is Google Play's monthly reviews report (Play Console → Download reports → Reviews). */
export function isGooglePlayReviews(headers: string[]): boolean {
  const h = new Set(headers.map(normalise));
  return h.has("packagename") && h.has("starrating") && h.has("reviewsubmitmillissinceepoch");
}

/**
 * Rows from Google Play's reviews report, ready to import: reviews with words, at or above
 * `minRating`. Dates come from the millisecond column, which doesn't depend on a time zone.
 */
export function googlePlayRows(headers: string[], rows: string[][], minRating: number): { rows: ImportRowInput[]; skipped: number } {
  const col = (name: string) => headers.findIndex((x) => normalise(x) === name);
  const [rating, title, text, millis, link] = ["starrating", "reviewtitle", "reviewtext", "reviewsubmitmillissinceepoch", "reviewlink"].map(col);
  const out: ImportRowInput[] = [];
  let skipped = 0;
  for (const r of rows) {
    const stars = Number(r[rating!]);
    const words = joinReviewTitle(r[title!], r[text!]);
    if (!words || !(stars >= minRating)) {
      skipped++;
      continue;
    }
    const ms = Number(r[millis!]);
    const url = r[link!]?.trim();
    out.push({
      authorName: GOOGLE_PLAY_REVIEWER,
      text: words,
      rating: String(stars),
      ...(Number.isFinite(ms) && ms > 0 ? { createdAt: new Date(ms).toISOString() } : {}),
      ...(url?.startsWith("https://") ? { sourceUrl: url } : {}),
    });
  }
  return { rows: out, skipped };
}
