import "server-only";
import Stripe from "stripe";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { highestTier, tierForPrice, type Tier } from "./plans";

export function billingEnvironment(): "sandbox" | "live" {
  return /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "") ? "sandbox" : "live";
}

export function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("Billing is not configured");
  return new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2 });
}

export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Billing database is not configured");
  return createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function currentUser() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error && error.status !== 400 && error.status !== 401 && error.status !== 403) throw new Error("Authentication is temporarily unavailable");
  return data.user;
}

export async function billingAccount(userId: string) {
  const { data, error } = await adminClient().from("billing_accounts").select("customer_id, blocked").eq("user_id", userId).eq("environment", billingEnvironment()).maybeSingle();
  if (error) throw new Error("Billing database is unavailable");
  return data as { customer_id: string; blocked: boolean } | null;
}

// Read Stripe's current state instead of trusting a client flag, redirect, or
// out-of-order webhook snapshot. Old tier names never grant paid access.
export async function userTier(userId: string): Promise<Tier> {
  const account = await billingAccount(userId);
  if (!account || account.blocked) return "free";
  const subscriptions = await stripeClient().subscriptions.list({ customer: account.customer_id, status: "all", limit: 100 });
  return highestTier(subscriptions.data
    .filter(s => s.status === "active" || s.status === "trialing")
    .flatMap(s => s.items.data.map(item => tierForPrice(item.price.id, process.env.STRIPE_PLUS_PRICE_ID, process.env.STRIPE_PRO_PRICE_ID))));
}

export async function consumeUsage(userId: string, feature: string, period: string, limit: number) {
  const { data, error } = await adminClient().rpc("claim_feature_usage", { p_user: userId, p_environment: billingEnvironment(), p_feature: feature, p_period: period, p_limit: limit });
  if (error) throw new Error("Usage tracking is unavailable");
  return data === true;
}

export function sameOrigin(req: Request) {
  return req.headers.get("origin") === new URL(req.url).origin;
}

export function privateJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
