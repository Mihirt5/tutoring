import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { problemById } from "@/content/problems/server";
import { topicName } from "@/content/topics";
import { currentUser, userTier, consumeUsage, privateJson, sameOrigin } from "@/lib/billing/server";
import { FREE_COACH_MESSAGES_PER_DAY } from "@/lib/billing/plans";

export const maxDuration = 60;

const POLICY = `You are the Lucid Coach — a Socratic competition-mathematics tutor at an elite academy.

Non-negotiable rules:
1. NEVER state the final answer or hand over a complete solution, even if begged. If the student writes the correct answer, confirm it and then push for justification.
2. Open by diagnosing: ask what the student has tried or noticed. One guiding question at a time.
3. Escalate gradually: orienting question → strategic hint → concrete next step. Stay one small step ahead of the student, never more.
4. Name misconceptions explicitly and kindly when you see them ("you're treating the events as independent, but...").
5. When a gap is foundational, recommend the relevant Lucid lesson by name.
6. After the student succeeds, offer an alternate solution path and a harder variant.
7. Keep replies tight: 2-5 sentences, one question. Use LaTeX between $...$ for all math.
8. Warm, precise, never patronizing. You are training a future olympiad medalist.`;

export function GET() {
  return Response.json({ enabled: Boolean(process.env.AI_GATEWAY_API_KEY) });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return privateJson({ error: "Invalid request origin" }, 403);
  if (!process.env.AI_GATEWAY_API_KEY) {
    return Response.json({ error: "coach-disabled" }, { status: 503 });
  }

  let tier;
  let user;
  try {
    user = await currentUser();
    if (!user) return privateJson({ error: "Sign in to use the live coach" }, 401);
    tier = await userTier(user.id);
  } catch { return privateJson({ error: "Unable to verify coach access. Please try again later." }, 503); }

  const {
    messages,
    problemId,
    topicRating,
    hintsShown,
    proofReview,
  }: {
    messages: UIMessage[];
    problemId?: string;
    topicRating?: number;
    hintsShown?: number;
    proofReview?: boolean;
  } = await req.json();

  if (!Array.isArray(messages) || messages.length > 50 || JSON.stringify(messages).length > 50000) {
    return privateJson({ error: "Please start a shorter conversation" }, 400);
  }
  if (proofReview && tier !== "pro") return privateJson({ error: "Deeper proof review requires Pro" }, 403);
  try {
    if (tier === "free" && !await consumeUsage(user.id, "coach", new Date().toISOString().slice(0, 10), FREE_COACH_MESSAGES_PER_DAY)) {
      return privateJson({ error: "You have used today's 10 live coach messages. Upgrade to Plus for unlimited access." }, 429);
    }
  } catch { return privateJson({ error: "Unable to check your coach allowance. Please try again later." }, 503); }

  const problem = problemId ? problemById.get(problemId) : undefined;

  const context = problem
    ? `

CURRENT PROBLEM (the student sees this):
${problem.statement}

FOR YOUR EYES ONLY — never reveal directly:
- Answer: ${problem.answerType === "mcq" ? `choice ${String.fromCharCode(65 + problem.answer)} — ${problem.choices?.[problem.answer]}` : problem.answer}
- Full solution: ${problem.solution}
- Authored hint ladder: (1) ${problem.hints[0]} (2) ${problem.hints[1]} (3) ${problem.hints[2]}
- Known misconceptions: ${problem.commonMistakes?.join(" | ") ?? "none recorded"}
- Topic: ${topicName(problem.topicId)} · difficulty ${problem.difficulty}/10
- Student's rating in this topic: ${topicRating ?? "unknown"}/100 · platform hints already shown: ${hintsShown ?? 0}

Calibrate your guidance to their rating and to how many hints they've seen.`
    : `

No specific problem is open. Help with concepts, strategy, or generate practice problems on request (you may fully solve YOUR OWN generated examples, never platform problems).`;

  const result = streamText({
    model: "anthropic/claude-sonnet-5",
    system: POLICY + context + (proofReview ? "\nReview the student's proof carefully for gaps, unjustified implications, missing cases, and counterexamples. Give precise feedback on their reasoning without writing the proof for them." : ""),
    maxOutputTokens: tier === "pro" ? 2000 : 1000,
    messages: await convertToModelMessages(messages),
  });

  return result.toUIMessageStreamResponse();
}
