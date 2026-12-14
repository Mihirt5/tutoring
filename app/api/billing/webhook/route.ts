import type Stripe from "stripe";
import { adminClient, billingEnvironment, stripeClient } from "@/lib/billing/server";
import { usesWhop } from "@/lib/billing/whop-config";

const supported = new Set([
  "checkout.session.completed", "checkout.session.async_payment_succeeded",
  "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted",
  "customer.subscription.paused", "customer.subscription.resumed",
  "invoice.paid", "invoice.payment_failed", "charge.dispute.created",
  "charge.refunded", "radar.early_fraud_warning.created",
]);

export async function POST(req: Request) {
  if (usesWhop() || !process.env.STRIPE_WEBHOOK_SECRET || !process.env.STRIPE_SECRET_KEY) return new Response("Billing unavailable", { status: 503 });
  const stripe = stripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  if (event.livemode !== (billingEnvironment() === "live")) return new Response("Wrong billing environment", { status: 400 });
  if (!supported.has(event.type)) return Response.json({ received: true });
  try {
    const object = event.data.object;
    let customer: string | null = null;
    if ("customer" in object) customer = typeof object.customer === "string" ? object.customer : object.customer?.id ?? null;
    if (event.type === "charge.dispute.created" || event.type === "radar.early_fraud_warning.created") {
      const chargeRef = (object as Stripe.Dispute | Stripe.Radar.EarlyFraudWarning).charge;
      const charge = typeof chargeRef === "string" ? await stripe.charges.retrieve(chargeRef) : chargeRef;
      customer = typeof charge?.customer === "string" ? charge.customer : charge?.customer?.id ?? null;
    }
    // A durable audit trail handles replay safely. Entitlements always read live
    // subscriptions, so delayed cancellation/payment events cannot restore access.
    const { error } = await adminClient().from("billing_events").insert({ event_id: event.id, environment: billingEnvironment(), event_type: event.type, customer_id: customer });
    if (error && error.code !== "23505") throw error;
    if (!error && (event.type.startsWith("charge.") || event.type.startsWith("radar."))) {
      console.warn("Billing risk event requires review", { eventId: event.id, type: event.type });
    }
    return Response.json({ received: true });
  } catch {
    return new Response("Webhook processing unavailable; retry required", { status: 503 });
  }
}
