import { currentUser, userTier, consumeUsage, privateJson, sameOrigin } from "@/lib/billing/server";
import { periodStart } from "@/lib/billing/plans";
import { trackById } from "@/content/tracks";
import { generateContest } from "@/lib/contest";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return privateJson({ error: "Invalid request origin" }, 403);
  try {
    const user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to start your monthly mock contest" }, 401);
    const { trackId } = await req.json();
    const track = trackById.get(trackId);
    if (!track) return privateJson({ error: "Unknown contest" }, 400);
    const tier = await userTier(user.id);
    // One monthly Starter attempt; one weekly Plus/Pro attempt, across all tracks.
    // Quotas are claimed when the clock starts, not when results are submitted.
    if (!await consumeUsage(user.id, tier === "free" ? "contest-month" : "contest-week", periodStart(tier), 1)) {
      return privateJson({ error: tier === "free" ? "Your monthly mock contest has been used. Upgrade for weekly contests." : "Your weekly mock contest has been used. A new contest unlocks next Monday (UTC)." }, 429);
    }
    return privateJson({ problems: generateContest(track, Math.floor(Math.random() * 100000)) });
  } catch { return privateJson({ error: "Contests are temporarily unavailable. Please try again later." }, 503); }
}
