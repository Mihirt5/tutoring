import { writeFileSync } from "node:fs";
import { PROBLEMS } from "../../content/problems/private";
// Only this generated, redacted catalog may be imported by browser components.
writeFileSync(new URL("../../content/problems/public.json", import.meta.url), JSON.stringify(PROBLEMS.map(({ solution: _solution, altSolutions: _alts, commonMistakes: _mistakes, ...problem }) => ({ ...problem, solution: "" }))) + "\n");
