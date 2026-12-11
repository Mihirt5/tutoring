import Link from "next/link";
import { BillingButton } from "@/components/billing/Upgrade";
import { billingEnvironment, currentUser, userTier } from "@/lib/billing/server";
import type { Tier } from "@/lib/billing/plans";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; plan?: string }> }) {
  const params = await searchParams;
  let tier: Tier = "free";
  let unavailable = false;
  let signedIn = false;
  try {
    const user = await currentUser(); signedIn = !!user;
    if (user) tier = await userTier(user.id);
  } catch { unavailable = true; }
  return <main className="page" style={{ maxWidth: "60rem", margin: "auto", padding: "3rem 1.5rem" }}>
    <Link href="/learn">Back to learning</Link><h1>Choose your plan</h1>
    {billingEnvironment() === "sandbox" && <p role="status"><strong>Test checkout:</strong> this preview uses Stripe sandbox payments. No real charges are made.</p>}
    <p>Current plan: <strong>{unavailable ? "temporarily unavailable" : tier === "free" ? "Starter" : tier === "plus" ? "Plus" : "Pro"}</strong></p>
    {params.checkout === "success" && <p role="status">Thank you. Your access updates after Stripe confirms your subscription. Refresh this page if payment is still processing.</p>}
    {unavailable && <p role="alert">We couldn’t verify billing right now. Please try again later.</p>}
    <div className="pricing-grid">
      <section className="glass" style={{ padding: "1.5rem" }}><h2>Starter · Free</h2><p>Full curriculum, problem bank, authored hints, 10 live coach messages per day, one mock contest per calendar month, and basic progress tracking.</p><Link className="btn btn-ghost" href="/learn">Start learning</Link></section>
      <section className="glass" style={{ padding: "1.5rem" }}><h2>Plus · $5/month</h2><p>Everything in Starter, unlimited live coach messages, one mock contest per calendar week, written problem-bank solutions, and full progress analytics.</p><BillingButton tier="plus">Get Plus</BillingButton></section>
      <section className="glass" style={{ padding: "1.5rem" }}><h2>Pro · $10/month</h2><p>Everything in Plus, deeper proof review, competition-day strategy guides, and early access to preview content when available.</p><BillingButton tier="pro">Get Pro</BillingButton></section>
    </div>
    {signedIn && <div style={{ marginTop: "2rem" }}><BillingButton portal>Manage subscription</BillingButton></div>}
    <p style={{ marginTop: "1.5rem" }}>Paid features require a verified active subscription. You can manage or cancel your subscription through billing.</p>
  </main>;
}
