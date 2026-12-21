import { describe, expect, it } from "vitest";
import { createSecretBox, hmacHex } from "./secrets.ts";
import { buyerFromEvent, verifyStripeSignature } from "./stripe.ts";

const secret = "whsec_test_secret_value_123";

export async function stripeHeader(body: string, sec = secret, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${await hmacHex(sec, `${t}.${body}`)}`;
}

describe("verifyStripeSignature", () => {
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  it("accepts a valid signature", async () => {
    expect(await verifyStripeSignature(body, await stripeHeader(body), secret)).toBe(true);
  });
  it("rejects a wrong secret, a changed body, an old timestamp or no header", async () => {
    expect(await verifyStripeSignature(body, await stripeHeader(body, "whsec_other"), secret)).toBe(false);
    expect(await verifyStripeSignature(body + " ", await stripeHeader(body), secret)).toBe(false);
    expect(await verifyStripeSignature(body, await stripeHeader(body, secret, Math.floor(Date.now() / 1000) - 600), secret)).toBe(false);
    expect(await verifyStripeSignature(body, undefined, secret)).toBe(false);
    expect(await verifyStripeSignature(body, "t=abc,v1=00", secret)).toBe(false);
  });
});

describe("buyerFromEvent", () => {
  it("reads checkout sessions and charges", () => {
    expect(
      buyerFromEvent({ id: "evt_1", type: "checkout.session.completed", data: { object: { payment_status: "paid", customer_details: { email: "Ana@Example.com ", name: "Ana Lee" } } } }),
    ).toEqual({ eventId: "evt_1", buyer: { email: "ana@example.com", name: "Ana Lee" } });
    expect(buyerFromEvent({ id: "evt_2", type: "charge.succeeded", data: { object: { billing_details: { email: "b@example.com", name: null } } } })).toEqual({
      eventId: "evt_2",
      buyer: { email: "b@example.com", name: null },
    });
  });
  it("ignores unpaid sessions, other events and missing emails", () => {
    expect(buyerFromEvent({ id: "e", type: "checkout.session.completed", data: { object: { payment_status: "unpaid", customer_details: { email: "a@b.co" } } } })).toBeNull();
    expect(buyerFromEvent({ id: "e", type: "customer.created", data: { object: { email: "a@b.co" } } })).toBeNull();
    expect(buyerFromEvent({ id: "e", type: "charge.succeeded", data: { object: {} } })).toBeNull();
  });
});

describe("secret box", () => {
  it("round-trips and refuses tampering or another key", async () => {
    const box = createSecretBox("app-secret");
    const sealed = await box.seal("whsec_abc");
    expect(sealed).not.toContain("whsec_abc");
    expect(await box.open(sealed)).toBe("whsec_abc");
    expect(await createSecretBox("other").open(sealed)).toBeNull();
    expect(await box.open(sealed.slice(0, -4) + "AAAA")).toBeNull();
  });
});
