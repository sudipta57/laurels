/**
 * Encrypts project secrets (Stripe signing secret, Resend key) at rest with AES-GCM.
 * The key is derived from BETTER_AUTH_SECRET, so a leaked database alone doesn't reveal them.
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

export function createSecretBox(appSecret: string) {
  const keyPromise = crypto.subtle
    .digest("SHA-256", enc.encode(`laurels-secrets-v1:${appSecret}`))
    .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));

  return {
    async seal(plain: string): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyPromise, enc.encode(plain)));
      return `v1:${b64(iv)}:${b64(data)}`;
    },
    async open(sealed: string | null | undefined): Promise<string | null> {
      if (!sealed) return null;
      const [v, iv, data] = sealed.split(":");
      if (v !== "v1" || !iv || !data) return null;
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await keyPromise, unb64(data));
        return dec.decode(plain);
      } catch {
        return null;
      }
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
