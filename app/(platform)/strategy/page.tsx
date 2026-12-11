import { Upgrade } from "@/components/billing/Upgrade";
import { currentUser, userTier } from "@/lib/billing/server";

export const dynamic = "force-dynamic";

export default async function StrategyPage() {
  let allowed = false;
  try { const user = await currentUser(); allowed = !!user && await userTier(user.id) === "pro"; } catch { /* fail closed */ }
  if (!allowed) return <div className="page"><h1>Competition-day strategy</h1><Upgrade feature="Competition-day strategy guides" pro /></div>;
  return <div className="page"><h1>Competition-day strategy</h1>
    <section className="glass" style={{ padding: "1.5rem", marginBlock: "1rem" }}><h2>Build a three-pass plan</h2><p>On the first pass, secure problems you can solve confidently without a long detour. Mark promising problems for the second pass and move on when you cannot identify a useful next step. Reserve your final pass for checking arithmetic, domain restrictions, case coverage, and the answer sheet.</p><p>Practice this pacing in a mock contest before using it on competition day. Keep a small time reserve rather than spending every remaining minute on a single difficult problem.</p></section>
    <section className="glass" style={{ padding: "1.5rem", marginBlock: "1rem" }}><h2>Use the contest's scoring rules</h2><p>For a multiple-choice contest awarding C points for a correct response, W for a wrong response, and B for a blank, answering has expected score pC + (1 − p)W. Answer when that exceeds B. Your confidence should come from valid eliminations or a mathematical argument, not from how familiar an option looks.</p><p>Check the actual contest rules before applying a guessing strategy. Integer-answer and proof contests need different approaches.</p></section>
    <section className="glass" style={{ padding: "1.5rem", marginBlock: "1rem" }}><h2>Audit a proof before submitting</h2><p>State exactly what you are proving. Check that every division is by a nonzero quantity and every implication goes in the direction you need. Test boundary cases and equality cases. In a counting argument, explain why every object is counted and none is counted twice.</p><p>If a proof has a gap, isolate it clearly and preserve the valid argument around it. Use Pro proof review in the coach to practice identifying these gaps in your own drafts.</p></section>
  </div>;
}
