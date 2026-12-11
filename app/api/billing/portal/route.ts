import { billingAccount, currentUser, privateJson, sameOrigin, stripeClient } from "@/lib/billing/server";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return privateJson({ error: "Invalid request origin" }, 403);
  try {
    const user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to manage billing", login: true }, 401);
    const account = await billingAccount(user.id);
    if (!account) return privateJson({ error: "No billing account yet. Choose a plan first." }, 404);
    const session = await stripeClient().billingPortal.sessions.create({ customer: account.customer_id, return_url: `${new URL(req.url).origin}/billing` });
    return privateJson({ url: session.url });
  } catch {
    return privateJson({ error: "Billing is temporarily unavailable. Please try again later." }, 503);
  }
}
