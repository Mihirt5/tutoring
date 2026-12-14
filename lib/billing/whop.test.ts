import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as whopWebhook } from "@/app/api/billing/whop/webhook/route";
import { whopConfig } from "./whop-config";
import { verifyWhopSignature } from "./whop-signature";
import { hostedWhopCheckout, whopMembershipTier } from "./whop-client";

vi.mock("server-only", () => ({}));

const variant = {
  id: "plan_plus", account: { id: "biz_lucid" }, billing_type: "renewal",
  billing_period: 30, initial_price: 0, renewal_price: 5, currency: "usd",
  trial_period_days: null, release_method: "buy_now", visibility: "hidden",
};
const reference = "4d31fa19-2d52-490b-8fd6-b4b81aa3a25f";

beforeEach(() => {
  vi.stubEnv("BILLING_PROVIDER", "whop");
  vi.stubEnv("WHOP_ENVIRONMENT", "sandbox");
  vi.stubEnv("WHOP_API_KEY", "fixture");
  vi.stubEnv("WHOP_WEBHOOK_SECRET", "ws_fixture");
  vi.stubEnv("WHOP_ACCOUNT_ID", "biz_lucid");
  vi.stubEnv("WHOP_PLUS_PLAN_ID", "plan_plus");
  vi.stubEnv("WHOP_PRO_PLAN_ID", "plan_pro");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://lucid.example");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Whop checkout", () => {
  it("pins the sandbox API and links a selected plan with an opaque local checkout reference", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(variant))
      .mockResolvedValueOnce(Response.json({ purchase_url: "https://sandbox.whop.com/checkout/ch_test/" }));
    vi.stubGlobal("fetch", fetcher);

    const config = whopConfig()!;
    expect(await hostedWhopCheckout(config, "plus", reference, "https://www.lucidmath.org")).toBe("https://sandbox.whop.com/checkout/ch_test/");
    const [url, request] = fetcher.mock.calls[1];
    expect(String(url)).toBe("https://sandbox-api.whop.com/api/v1/checkout_configurations");
    expect(new Headers(request?.headers).get("Api-Version-Date")).toBe("2026-12-13");
    expect(JSON.parse(request!.body as string)).toEqual({
      account_id: "biz_lucid",
      variant_id: "plan_plus",
      metadata: { lucidmath_checkout_reference: reference },
      mode: "payment",
      redirect_url: "https://www.lucidmath.org/billing?checkout=success",
    });
  });

  it("refuses checkout when the variant belongs to a different seller or has the wrong price", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...variant, account: { id: "biz_other" } }))
      .mockResolvedValueOnce(Response.json({ ...variant, renewal_price: 50 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(hostedWhopCheckout(whopConfig()!, "plus", reference, "https://www.lucidmath.org")).rejects.toThrow();
    await expect(hostedWhopCheckout(whopConfig()!, "plus", reference, "https://www.lucidmath.org")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("refuses to redirect a sandbox buyer to a live or untrusted checkout", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(variant))
      .mockResolvedValueOnce(Response.json({ purchase_url: "https://whop.com/checkout/ch_live/" }));
    vi.stubGlobal("fetch", fetcher);
    await expect(hostedWhopCheckout(whopConfig()!, "plus", reference, "https://www.lucidmath.org")).rejects.toThrow();
  });

  it("requires an explicit environment, signing secret, and distinct plans", () => {
    vi.stubEnv("WHOP_ENVIRONMENT", "");
    expect(whopConfig()).toBeNull();
    vi.stubEnv("WHOP_ENVIRONMENT", "live");
    vi.stubEnv("WHOP_WEBHOOK_SECRET", "");
    expect(whopConfig()).toBeNull();
    vi.stubEnv("WHOP_WEBHOOK_SECRET", "ws_fixture");
    vi.stubEnv("WHOP_PRO_PLAN_ID", "plan_plus");
    expect(whopConfig()).toBeNull();
  });
});

describe("Whop membership access", () => {
  it("grants the configured live tier only for the seller's current active membership", () => {
    vi.stubEnv("WHOP_ENVIRONMENT", "live");
    const config = whopConfig()!;
    const membership = { account: { id: "biz_lucid" }, variant_id: "plan_pro", status: "active" };
    expect(whopMembershipTier(config, membership)).toBe("pro");
    expect(whopMembershipTier(config, { ...membership, status: "past_due" })).toBe("free");
    expect(whopMembershipTier(config, { ...membership, status: "canceled" })).toBe("free");
    expect(whopMembershipTier(config, { ...membership, account: { id: "biz_other" } })).toBe("free");
    expect(whopMembershipTier(config, { ...membership, variant_id: "plan_other" })).toBe("free");
  });

  it("checks the documented webhook signature over the exact body within five minutes", () => {
    const body = Buffer.from('{"id":"msg_bQPHmO2eBnHYtWWuxAN9K3Xd","type":"payment.succeeded","api_version":"v1"}');
    const headers = new Headers({
      "webhook-id": "msg_bQPHmO2eBnHYtWWuxAN9K3Xd",
      "webhook-timestamp": "1786381404",
      "webhook-signature": "v1,046B11XXOpx7zrQSTM+XYW8FwYZ+NqHCuvMDAF5Wr/A=",
    });
    const secret = "ws_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    expect(verifyWhopSignature(body, headers, secret, 1786381404)).toBe(true);
    expect(verifyWhopSignature(Buffer.concat([body, Buffer.from(" ")]), headers, secret, 1786381404)).toBe(false);
    expect(verifyWhopSignature(body, headers, secret, 1786381705)).toBe(false);
  });
});

function membershipEvent(account = "biz_lucid", signed = true, variant = "plan_plus", oldPayload = false) {
  const id = "msg_test";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({
    ...(oldPayload ? { id: "evt_test", company_id: account } : { id, account_id: account, api_version: "v1" }),
    type: "membership.activated",
    data: { id: "mem_test", ...(oldPayload ? { plan: { id: variant } } : { variant_id: variant }), user_id: "user_untrusted" },
  });
  const signature = createHmac("sha256", signed ? "ws_fixture" : "ws_wrong")
    .update(`${id}.${timestamp}.${body}`).digest("base64");
  return new Request("https://www.lucidmath.org/api/billing/whop/webhook", {
    method: "POST", body, headers: {
      "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}`,
    },
  });
}

describe("Whop membership webhook", () => {
  it.each([false, true])("links the checkout owner idempotently with legacy payload fields set to %s", async (oldPayload) => {
    const buyer = "e74c6085-05d1-40c7-98ce-14870987c333";
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({
        id: "mem_test", account: { id: "biz_lucid" }, status: "active",
        variant_id: "plan_plus", metadata: { lucidmath_checkout_reference: reference },
      }))
      .mockResolvedValueOnce(Response.json([{ user_id: buyer }]))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);

    expect((await whopWebhook(membershipEvent("biz_lucid", true, "plan_plus", oldPayload))).status).toBe(204);
    const [lookup] = fetcher.mock.calls[1];
    expect(new URL(String(lookup)).searchParams.get("checkout_reference")).toBe(`eq.${reference}`);
    const [write, options] = fetcher.mock.calls[2];
    expect(new URL(String(write)).searchParams.get("on_conflict")).toBe("environment,membership_id");
    expect(new Headers(options?.headers).get("Prefer")).toContain("resolution=ignore-duplicates");
    expect(JSON.parse(options!.body as string)).toEqual({ environment: "sandbox", membership_id: "mem_test", user_id: buyer });
  });

  it("ignores another seller or product and rejects an invalid signature before reading memberships", async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    expect((await whopWebhook(membershipEvent("biz_other"))).status).toBe(204);
    expect((await whopWebhook(membershipEvent("biz_lucid", true, "plan_other"))).status).toBe(204);
    expect((await whopWebhook(membershipEvent("biz_lucid", false))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
