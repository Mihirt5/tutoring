import { randomBytes } from "node:crypto";
import { adminClient, billingAccount, billingEnvironment, currentUser, privateJson, sameOrigin, stripeClient } from "@/lib/billing/server";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return privateJson({ error: "Invalid request origin" }, 403);
  try {
    const user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to choose a plan", login: true }, 401);
    const { tier } = await req.json();
    if (tier !== "plus" && tier !== "pro") return privateJson({ error: "Choose Plus or Pro" }, 400);
    const price = tier === "plus" ? process.env.STRIPE_PLUS_PRICE_ID : process.env.STRIPE_PRO_PRICE_ID;
    if (!price) return privateJson({ error: "This plan is not available for checkout yet. Please try again later." }, 503);
    const stripe = stripeClient();
    let account = await billingAccount(user.id);
    if (!account) {
      const customer = await stripe.customers.create({ email: user.email }, { idempotencyKey: `lucid-customer-${user.id}` });
      const { error } = await adminClient().from("billing_accounts").upsert({ user_id: user.id, customer_id: customer.id, environment: billingEnvironment() }, { onConflict: "user_id,environment", ignoreDuplicates: true });
      if (error) throw error;
      account = await billingAccount(user.id);
    }
    if (!account || account.blocked) return privateJson({ error: "Please contact support before changing your subscription." }, 403);
    const existing = await stripe.subscriptions.list({ customer: account.customer_id, status: "all", limit: 100 });
    if (existing.data.some(s => !["canceled", "incomplete_expired"].includes(s.status))) {
      return privateJson({ error: "You already have a subscription. Manage it in billing to change plans." }, 409);
    }
    const origin = new URL(req.url).origin;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription", customer: account.customer_id,
      line_items: [{ price, quantity: 1 }],
      integration_identifier: `lucid_${randomBytes(8).toString("hex").replace(/[0-9]/g, "a").slice(0, 8)}`,
      success_url: `${origin}/billing?checkout=success`, cancel_url: `${origin}/billing`,
    }, { idempotencyKey: `lucid-checkout-${user.id}-${tier}-${Math.floor(Date.now() / 600000)}` });
    return privateJson({ url: session.url });
  } catch {
    return privateJson({ error: "Checkout is temporarily unavailable. Please try again later." }, 503);
  }
}
