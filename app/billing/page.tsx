import Link from "next/link";
import { BillingButton } from "@/components/billing/Upgrade";
import { checkoutPrices, monthlyPriceCents } from "@/lib/billing/checkout-config";
import { billingAccount, billingEnvironment, currentUser, userTier } from "@/lib/billing/server";
import { usesWhop, whopConfig } from "@/lib/billing/whop-config";
import { whopBillingStatus } from "@/lib/billing/whop-service";
import type { Tier } from "@/lib/billing/plans";

const paidPlans = [
  {
    tier: "plus",
    name: "Plus",
    description: "Everything in Starter, unlimited live coach messages, one mock contest per calendar week, written problem-bank solutions, and full progress analytics.",
  },
  {
    tier: "pro",
    name: "Pro",
    description: "Everything in Plus, deeper proof review, competition-day strategy guides, and early access to preview content when available.",
  },
] as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; plan?: string }> }) {
  const params = await searchParams;
  const whop = usesWhop();
  const provider = whop ? "Whop" : "Stripe";
  const canCheckout = Boolean(whop ? whopConfig() : checkoutPrices());
  let tier: Tier = "free";
  let unavailable = false;
  let signedIn = false;
  let hasBillingAccount = false;

  try {
    const user = await currentUser();
    if (user) {
      signedIn = true;
      if (whop) {
        ({ hasBillingAccount, tier } = await whopBillingStatus(user.id));
      } else {
        hasBillingAccount = Boolean(await billingAccount(user.id));
        if (hasBillingAccount) tier = await userTier(user.id);
      }
    }
  } catch { unavailable = true; }

  const currentPlan = paidPlans.find((plan) => plan.tier === tier)?.name ?? "Starter";

  return (
    <main className="container section">
      <Link href={signedIn ? "/dashboard" : "/learn"}>
        {signedIn ? "Back to dashboard" : "Back to learning"}
      </Link>
      <header className="section-head">
        <h1>Plans &amp; billing</h1>
        {signedIn && !unavailable && <p>Current plan <strong>{currentPlan}</strong></p>}
        {canCheckout && billingEnvironment() === "sandbox" && (
          <p role="status">{provider} test mode. No real charges.</p>
        )}
        {params.checkout === "success" && tier === "free" && (
          <p role="status">{provider} is confirming your subscription. Refresh this page to check your plan.</p>
        )}
        {(unavailable || !canCheckout) && (
          <p role="status">Checkout is temporarily unavailable.</p>
        )}
      </header>

      <div className="pricing-grid">
        <section className="card glass price-card">
          <h2>Starter · Free</h2>
          <p>Full curriculum, problem bank, authored hints, 10 live coach messages per day, one mock contest per calendar month, and basic progress tracking.</p>
          <Link className="btn btn-ghost" href="/learn">Start learning</Link>
        </section>
        {paidPlans.map((plan) => (
          <section
            key={plan.tier}
            className={`card glass price-card${params.plan === plan.tier ? " featured" : ""}`}
          >
            <h2>{plan.name} · ${monthlyPriceCents[plan.tier] / 100}/month</h2>
            <p>{plan.description}</p>
            {!unavailable && tier === plan.tier && <p>Current plan</p>}
            {!unavailable && tier !== "free" && tier !== plan.tier && (
              <BillingButton portal>{whop ? "Manage in Whop" : "Change plan in Stripe"}</BillingButton>
            )}
            {!unavailable && canCheckout && tier === "free" && (
              signedIn ? <BillingButton tier={plan.tier}>Get {plan.name}</BillingButton> :
                <Link
                  className="btn btn-solid"
                  href={`/login?next=${encodeURIComponent(`/billing?plan=${plan.tier}`)}`}
                >
                  Log in to get {plan.name}
                </Link>
            )}
          </section>
        ))}
      </div>
      {hasBillingAccount && (
        <div style={{ marginTop: "2rem" }}>
          <BillingButton portal className="btn btn-ghost">Manage subscription</BillingButton>
        </div>
      )}
    </main>
  );
}
