import { checkoutPrices, monthlyPriceCents } from "@/lib/billing/checkout-config";
import { adminClient, billingAccount, billingEnvironment, currentUser, privateJson, sameOrigin, stripeClient } from "@/lib/billing/server";
import { hostedWhopCheckout } from "@/lib/billing/whop-client";
import { usesWhop, whopConfig } from "@/lib/billing/whop-config";
import { whopCheckoutReference, whopMemberships } from "@/lib/billing/whop-service";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return privateJson({ error: "Invalid request origin" }, 403);
  try {
    const user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to choose a plan", login: true }, 401);
    const input = await req.json().catch(() => null);
    const tier: unknown = input?.tier;
    if (tier !== "plus" && tier !== "pro") return privateJson({ error: "Choose Plus or Pro" }, 400);
    const origin = new URL(req.url).origin;
    if (usesWhop()) {
      const config = whopConfig();
      if (!config) return privateJson({ error: "Whop checkout is temporarily unavailable." }, 503);
      const memberships = await whopMemberships(user.id, config);
      if (memberships.some(({ status }) => !["canceled", "expired"].includes(status))) {
        return privateJson({ error: "Manage your existing subscription in Whop to change plans." }, 409);
      }
      const reference = await whopCheckoutReference(user.id, config);
      return privateJson({ url: await hostedWhopCheckout(config, tier, reference, origin) });
    }

    const prices = checkoutPrices();
    if (!prices) return privateJson({ error: "Checkout is temporarily unavailable. Please try again later." }, 503);

    const stripe = stripeClient();
    const priceId = prices[tier];
    const price = await stripe.prices.retrieve(priceId);
    if (!price.active || price.currency !== "usd" || price.unit_amount !== monthlyPriceCents[tier] ||
        price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 ||
        price.recurring.usage_type !== "licensed") {
      console.error("Stripe price differs from the advertised monthly plan", { tier, priceId });
      return privateJson({ error: "This plan is temporarily unavailable. Please try again later." }, 503);
    }

    let account = await billingAccount(user.id);
    if (!account) {
      const customer = await stripe.customers.create({ email: user.email }, { idempotencyKey: `lucid-customer-${user.id}` });
      const { error } = await adminClient().from("billing_accounts").upsert({ user_id: user.id, customer_id: customer.id, environment: billingEnvironment() }, { onConflict: "user_id,environment", ignoreDuplicates: true });
      if (error) throw error;
      account = await billingAccount(user.id);
    }
    if (!account || account.blocked) return privateJson({ error: "Please contact support before changing your subscription." }, 403);

    const sessions = stripe.checkout.sessions;
    const { data: [previous] } = await sessions.list({ customer: account.customer_id, limit: 1 });
    const existing = await stripe.subscriptions.list({ customer: account.customer_id, status: "all", limit: 100 });
    if (existing.data.some(s => !["canceled", "incomplete_expired"].includes(s.status))) {
      return privateJson({ error: "You already have a subscription. Manage it in billing to change plans." }, 409);
    }
    if (previous?.status === "open") {
      if (previous.metadata?.price_id === priceId && previous.url) {
        return privateJson({ url: previous.url });
      }
      await sessions.expire(previous.id);
    }

    const session = await sessions.create({
      mode: "subscription", customer: account.customer_id,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { price_id: priceId },
      adaptive_pricing: { enabled: false },
      integration_identifier: "lucid_checkout_zqmxrbfa",
      success_url: `${origin}/billing?checkout=success`,
      cancel_url: `${origin}/billing?plan=${tier}`,
    }, { idempotencyKey: `lucid-checkout-${account.customer_id}-${previous?.id ?? "initial"}` });
    if (!session.url) throw new Error("Stripe did not return a Checkout URL");
    return privateJson({ url: session.url });
  } catch (error) {
    console.error("Could not start checkout", {
      code: typeof error === "object" && error !== null && "code" in error ? error.code : undefined,
      requestId: typeof error === "object" && error !== null && "requestId" in error ? error.requestId : undefined,
    });
    return privateJson({ error: "Checkout is temporarily unavailable. Please try again later." }, 503);
  }
}
