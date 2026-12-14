import { problemById } from "@/content/problems/server";
import { currentUser, privateJson, userTier } from "@/lib/billing/server";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to access solutions" }, 401);
    if (await userTier(user.id) === "free") return privateJson({ error: "Written solutions require Plus or Pro" }, 403);
    const problem = problemById.get((await params).id);
    if (!problem) return privateJson({ error: "Unknown problem" }, 404);
    return privateJson({ solution: problem.solution, altSolutions: problem.altSolutions, commonMistakes: problem.commonMistakes });
  } catch { return privateJson({ error: "Unable to verify access. Please try again later." }, 503); }
}
