/**
 * Encrypts saved secrets (Stripe signing secret, email and storage keys, webhook secrets) at rest with AES-GCM,
 * so a leaked database alone doesn't reveal them.
 *
 * "v2:" values use a key derived from ENCRYPTION_KEY. "v1:" values, from before that existed, use one derived
 * from the sign-in secret: they still open, and `rekey()` (run by the background job) moves them to v2.
 * Without ENCRYPTION_KEY, new values are sealed as v1, as before.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function deriveKey(label: string, secret: string): Promise<CryptoKey> {
  return crypto.subtle
    .digest("SHA-256", enc.encode(`${label}:${secret}`))
    .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
}

export function createSecretBox(authSecret: string, encryptionKey?: string) {
  const keys: Record<string, Promise<CryptoKey>> = { v1: deriveKey("laurels-secrets-v1", authSecret) };
  if (encryptionKey) keys.v2 = deriveKey("laurels-secrets-v2", encryptionKey);
  const current = encryptionKey ? "v2" : "v1";

  return {
    /** The version new values are sealed with. */
    current,
    async seal(plain: string): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keys[current]!, enc.encode(plain)));
      return `${current}:${b64(iv)}:${b64(data)}`;
    },
    async open(sealed: string | null | undefined): Promise<string | null> {
      if (!sealed) return null;
      const [v, iv, data] = sealed.split(":");
      const key = v ? keys[v] : undefined;
      if (!key || !iv || !data) return null;
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key, unb64(data));
        return dec.decode(plain);
      } catch {
        return null;
      }
    },
    /** True when a value was sealed with an older key and should be sealed again. */
    stale(sealed: string | null | undefined): boolean {
      return Boolean(sealed) && !sealed!.startsWith(`${current}:`);
    },
  };
}
export type SecretBox = ReturnType<typeof createSecretBox>;

/** Constant-time comparison of two hex/ASCII strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
