import type { ImportRow } from "@laurels/shared";

/**
 * Your own app's reviews, through Apple's official App Store Connect API
 * (GET /v1/apps/{id}/customerReviews). The key is the owner's own and is used only
 * for the one import: it's never stored.
 */

export interface AppStoreKey {
  /** Team keys have an issuer ID; individual keys don't. */
  issuerId?: string;
  keyId: string;
  /** The .p8 file's contents (PKCS #8, PEM). */
  privateKey: string;
}

export interface AppStoreReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  reviewerNickname: string | null;
  createdDate: string | null;
  territory: string | null;
}

const API = "https://api.appstoreconnect.apple.com/v1";

/** The app's Apple ID from an App Store link ("…/id1234567890") or the number itself. */
export function parseAppId(input: string): string | null {
  const s = input.trim();
  if (/^\d{5,15}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (!/(^|\.)apple\.com$/.test(u.hostname)) return null;
    return u.pathname.match(/\/id(\d{5,15})(?:\/|$)/)?.[1] ?? null;
  } catch {
    return null;
  }
}

const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let s = "";
  for (const b of raw) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** The DER bytes of a PEM private key, or null when it doesn't look like one. */
function pemToDer(pem: string): Uint8Array<ArrayBuffer> | null {
  const body = pem.replace(/-----(BEGIN|END) [A-Z ]+-----/g, "").replace(/\s+/g, "");
  if (!body || !/^[A-Za-z0-9+/]+=*$/.test(body)) return null;
  try {
    return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** A 15-minute ES256 token for the App Store Connect API (Apple allows at most 20). */
export async function appStoreToken(key: AppStoreKey, now = Date.now()): Promise<string> {
  const der = pemToDer(key.privateKey);
  if (!der) throw new AppStoreError("That doesn't look like a .p8 key. Paste the whole file, including the BEGIN and END lines.");
  let signingKey: CryptoKey;
  try {
    signingKey = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  } catch {
    throw new AppStoreError("That doesn't look like a .p8 key from App Store Connect.");
  }
  const iat = Math.floor(now / 1000);
  const header = { alg: "ES256", kid: key.keyId, typ: "JWT" };
  const payload = { ...(key.issuerId ? { iss: key.issuerId } : { sub: "user" }), iat, exp: iat + 15 * 60, aud: "appstoreconnect-v1" };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  // WebCrypto's ECDSA signature is already the r||s form JWS wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, new TextEncoder().encode(input)));
  return `${input}.${b64url(sig)}`;
}

/** A problem worth showing to the person as it is. */
export class AppStoreError extends Error {}

function explain(status: number): string {
  if (status === 401) return "Apple didn't accept that key. Check the issuer ID, the key ID and the .p8 file.";
  if (status === 403) return "That key isn't allowed to read customer reviews. Make one with access to your app's reviews.";
  if (status === 404) return "Apple doesn't know that app, or it doesn't belong to this key's team. Check the app's link or ID.";
  if (status === 429) return "Apple says too many requests. Try again in a minute.";
  return `Apple answered ${status}. Try again in a minute.`;
}

/** Newest reviews first, up to `max`, following Apple's paging links. */
export async function fetchAppStoreReviews(appId: string, key: AppStoreKey, opts: { fetch?: typeof fetch; max?: number } = {}): Promise<AppStoreReview[]> {
  const doFetch = opts.fetch ?? fetch;
  const max = opts.max ?? 1000;
  const token = await appStoreToken(key);
  const reviews: AppStoreReview[] = [];
  let url: string | null = `${API}/apps/${appId}/customerReviews?sort=-createdDate&limit=200`;
  while (url && reviews.length < max) {
    // Only ever follow links back to Apple's API.
    if (!url.startsWith(`${API}/`)) break;
    const res: Response = await doFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new AppStoreError(explain(res.status));
    const page = (await res.json()) as { data?: { id: string; attributes?: Partial<AppStoreReview> }[]; links?: { next?: string } };
    for (const item of page.data ?? []) {
      const a = item.attributes ?? {};
      reviews.push({
        id: item.id,
        rating: Number(a.rating ?? 0),
        title: a.title ?? null,
        body: a.body ?? null,
        reviewerNickname: a.reviewerNickname ?? null,
        createdDate: a.createdDate ?? null,
        territory: a.territory ?? null,
      });
    }
    url = page.links?.next ?? null;
  }
  return reviews.slice(0, max);
}

/** A review as an import row: the title leads into the words, like the App Store shows it. */
export function reviewToRow(r: AppStoreReview, appId: string): ImportRow | null {
  const title = r.title?.trim() ?? "";
  const body = r.body?.trim() ?? "";
  if (!title && !body) return null;
  const text = !title || body.toLowerCase().startsWith(title.toLowerCase()) ? body : !body ? title : `${/[.!?…]$/.test(title) ? title : `${title}.`} ${body}`;
  const date = r.createdDate && !Number.isNaN(Date.parse(r.createdDate)) ? new Date(r.createdDate).toISOString() : undefined;
  return {
    authorName: (r.reviewerNickname?.trim() || "App Store reviewer").slice(0, 80),
    text: text.slice(0, 5000),
    rating: r.rating >= 1 && r.rating <= 5 ? Math.round(r.rating) : undefined,
    createdAt: date,
    sourceUrl: `https://apps.apple.com/app/id${appId}`,
  } as ImportRow;
}
