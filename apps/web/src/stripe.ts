import { hmacHex, safeEqual } from "./secrets.ts";

/**
 * Checks a Stripe webhook signature (the `Stripe-Signature` header) the way Stripe documents it:
 * HMAC-SHA256 of `${timestamp}.${rawBody}` with the endpoint's signing secret, within 5 minutes.
 */
export async function verifyStripeSignature(rawBody: string, header: string | undefined, secret: string, now = Date.now()): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !/^\d+$/.test(t) || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = await hmacHex(secret, `${t}.${rawBody}`);
  return signatures.some((s) => safeEqual(s, expected));
}

export interface Buyer {
  email: string;
  name: string | null;
}

/** The buyer from the Stripe events we act on, or null for anything else. */
export function buyerFromEvent(event: unknown): { eventId: string; buyer: Buyer } | null {
  const e = event as { id?: string; type?: string; livemode?: boolean; data?: { object?: Record<string, any> } };
  const obj = e?.data?.object;
  if (!e?.id || !obj) return null;
  let email: unknown;
  let name: unknown;
  if (e.type === "checkout.session.completed") {
    if (obj.payment_status && obj.payment_status !== "paid" && obj.payment_status !== "no_payment_required") return null;
    email = obj.customer_details?.email ?? obj.customer_email;
    name = obj.customer_details?.name;
  } else if (e.type === "charge.succeeded") {
    email = obj.billing_details?.email ?? obj.receipt_email;
    name = obj.billing_details?.name;
  } else {
    return null;
  }
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 200) return null;
  return {
    eventId: e.id,
    buyer: { email: clean, name: typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : null },
  };
}
