import { Dashboard } from "@/components/Dashboard";
import { currentUser, userTier } from "@/lib/billing/server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let fullAnalytics = false;
  let signedIn = false;
  try {
    const user = await currentUser();
    if (user) {
      signedIn = true;
      fullAnalytics = await userTier(user.id) !== "free";
    }
  } catch { /* Basic progress stays available when billing cannot be verified. */ }
  return <Dashboard fullAnalytics={fullAnalytics} signedIn={signedIn} />;
}
