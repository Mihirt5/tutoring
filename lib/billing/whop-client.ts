import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { monthlyPriceCents } from "./checkout-config";
import { tierForPrice, type Tier } from "./plans";
import { whopApiVersion, type WhopConfig } from "./whop-config";

export const membershipId = z.string().regex(/^mem_[A-Za-z0-9]+$/);
const accountSchema = z.object({ id: z.string() });
const variantSchema = z.object({
  id: z.string(),
  account: accountSchema,
  billing_type: z.string(),
  billing_period: z.number().nullable(),
  initial_price: z.number(),
  renewal_price: z.number(),
  currency: z.string(),
  trial_period_days: z.number().nullish(),
  release_method: z.string(),
  visibility: z.string(),
});
const membershipSchema = z.object({
  id: membershipId,
  account: accountSchema,
  status: z.string(),
  variant_id: z.string(),
  metadata: z.object({ lucidmath_checkout_reference: z.uuid().optional() }).optional(),
  manage_url: z.string().nullish(),
});

export type WhopMembership = z.infer<typeof membershipSchema>;
type PaidTier = Exclude<Tier, "free">;

async function requestWhop(config: WhopConfig, path: string, body?: object) {
  const headers = new Headers({
    Authorization: `Bearer ${config.apiKey}`,
    "Api-Version-Date": whopApiVersion,
  });
  const payload = body && JSON.stringify(body);
  if (payload) {
    const hash = createHash("sha256").update(path).update(payload).digest("hex");
    headers.set("Idempotency-Key", hash);
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(new URL(`/api/v1/${path}`, config.apiOrigin), {
    method: body ? "POST" : "GET",
    headers,
    body: payload,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Whop returned HTTP ${response.status}`);
  return response.json();
}

function whopUrl(config: WhopConfig, value: string | null | undefined, prefix: string) {
  if (!value) return null;
  const url = new URL(value);
  if (url.origin !== config.siteOrigin || url.username || url.password ||
      !url.pathname.startsWith(prefix)) return null;
  return url.toString();
}

export async function hostedWhopCheckout(
  config: WhopConfig, tier: PaidTier, reference: string, origin: string,
) {
  const plan = config.plans[tier];
  const variant = variantSchema.parse(await requestWhop(config, `variants/${plan}`));
  if (
    variant.id !== plan || variant.account.id !== config.account ||
    variant.billing_type !== "renewal" || variant.billing_period !== 30 ||
    variant.currency !== "usd" || variant.initial_price !== 0 ||
    variant.renewal_price !== monthlyPriceCents[tier] / 100 ||
    Boolean(variant.trial_period_days) || variant.release_method !== "buy_now" ||
    variant.visibility === "archived"
  ) throw new Error("Whop variant differs from the LucidMath price");

  const result = z.object({ purchase_url: z.string().nullable() }).parse(
    await requestWhop(config, "checkout_configurations", {
      account_id: config.account,
      variant_id: plan,
      metadata: { lucidmath_checkout_reference: reference },
      mode: "payment",
      redirect_url: `${origin}/billing?checkout=success`,
    }),
  );
  const url = whopUrl(config, result.purchase_url, "/checkout/");
  if (!url) throw new Error("Whop did not return a checkout URL for this environment");
  return url;
}

export async function retrieveWhopMembership(config: WhopConfig, id: string) {
  const member = membershipSchema.parse(await requestWhop(config, `memberships/${membershipId.parse(id)}`));
  if (member.id !== id || member.account.id !== config.account) {
    throw new Error("Whop membership belongs to a different seller");
  }
  return member;
}

export function whopMembershipTier(
  config: WhopConfig,
  membership: Pick<WhopMembership, "account" | "status" | "variant_id">,
): Tier {
  if (membership.account.id !== config.account || !["active", "trialing"].includes(membership.status)) return "free";
  return tierForPrice(membership.variant_id, config.plans.plus, config.plans.pro);
}

export function whopManagementUrl(config: WhopConfig, membership: WhopMembership) {
  return whopUrl(config, membership.manage_url, "/billing/manage/");
}
