import "server-only";

import { z } from "zod";
import { adminClient } from "./database";
import { highestTier } from "./plans";
import { retrieveWhopMembership, whopManagementUrl, whopMembershipTier } from "./whop-client";
import { whopConfig, type WhopConfig } from "./whop-config";

export async function whopCheckoutReference(userId: string, config: WhopConfig) {
  const supabase = adminClient();
  const key = { user_id: userId, environment: config.environment };
  const result = await supabase.from("whop_billing_accounts")
    .upsert(key, { onConflict: "user_id,environment", ignoreDuplicates: true });
  if (result.error) throw new Error("Could not initialize Whop billing");

  const { data, error } = await supabase.from("whop_billing_accounts")
    .select("checkout_reference").match(key).single();
  if (error || !data?.checkout_reference) throw new Error("Could not read Whop billing account");
  return z.uuid().parse(data.checkout_reference);
}

export async function whopMemberships(userId: string, config: WhopConfig) {
  const { data, error } = await adminClient().from("whop_memberships")
    .select("membership_id").match({ user_id: userId, environment: config.environment });
  if (error) throw new Error("Could not read Whop subscriptions");
  return Promise.all(data.map(({ membership_id }) => retrieveWhopMembership(config, membership_id)));
}

export async function whopBillingStatus(userId: string) {
  const config = whopConfig();
  if (!config) return { tier: "free" as const, hasBillingAccount: false };
  const memberships = await whopMemberships(userId, config);
  return {
    tier: highestTier(memberships.map((membership) => whopMembershipTier(config, membership))),
    hasBillingAccount: memberships.length > 0,
  };
}

export async function linkWhopMembership(config: WhopConfig, membershipId: string) {
  const membership = await retrieveWhopMembership(config, membershipId);
  const reference = z.uuid().safeParse(membership.metadata?.lucidmath_checkout_reference);
  if (!reference.success || !Object.values(config.plans).includes(membership.variant_id)) return;

  const supabase = adminClient();
  const { data: account, error } = await supabase.from("whop_billing_accounts")
    .select("user_id").match({ environment: config.environment, checkout_reference: reference.data }).maybeSingle();
  if (error) throw new Error("Could not resolve the Whop checkout reference");
  if (!account) return;

  // Membership ownership is immutable across event retries and applies only within this environment.
  const result = await supabase.from("whop_memberships").upsert({
    membership_id: membership.id, environment: config.environment, user_id: account.user_id,
  }, { onConflict: "environment,membership_id", ignoreDuplicates: true });
  if (result.error) throw new Error("Could not record Whop membership");
}

export async function whopPortal(userId: string, config: WhopConfig) {
  const memberships = await whopMemberships(userId, config);
  const current = memberships.find((membership) => !["canceled", "expired"].includes(membership.status));
  const item = current ?? memberships[0];
  if (!item) return null;
  return whopManagementUrl(config, item) ?? `${config.siteOrigin}/@me/settings/orders/`;
}
