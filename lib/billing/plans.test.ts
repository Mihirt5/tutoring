import { describe, expect, it } from "vitest";
import { highestTier, periodStart, safeNext, tierForPrice } from "./plans";
import { PROBLEMS } from "@/content/problems";
import { PROBLEMS as PRIVATE_PROBLEMS } from "@/content/problems/private";

describe("plan boundaries", () => {
  it("recognizes only configured price IDs and chooses the highest active tier", () => {
    expect(tierForPrice("unknown", "plus", "pro")).toBe("free");
    expect(tierForPrice("pro", "plus", "pro")).toBe("pro");
    expect(tierForPrice("plus", "plus", "pro")).toBe("plus");
    expect(highestTier(["free", "pro", "plus"])).toBe("pro");
    expect(highestTier([])).toBe("free");
  });
  it("uses UTC calendar months and Monday weeks across year boundaries", () => {
    expect(periodStart("free", new Date("2027-01-03T23:59:59Z"))).toBe("2027-01-01");
    expect(periodStart("plus", new Date("2027-01-03T23:59:59Z"))).toBe("2026-12-28");
    expect(periodStart("pro", new Date("2027-01-04T00:00:00Z"))).toBe("2027-01-04");
  });
  it("rejects external and backslash redirects", () => {
    for (const value of ["//evil.test", "/\\evil.test", "https://evil.test", "/\n/evil.test", null]) expect(safeNext(value)).toBe("/learn");
    expect(safeNext("/billing?plan=pro")).toBe("/billing?plan=pro");
  });
  it("keeps paid solution text out of the entire public problem catalog", () => {
    expect(PROBLEMS.length).toBe(PRIVATE_PROBLEMS.length);
    expect(PRIVATE_PROBLEMS.some(p => p.solution.length > 0)).toBe(true);
    for (const problem of PROBLEMS) {
      expect(problem.solution).toBe("");
      expect(problem.altSolutions).toBeUndefined();
      expect(problem.commonMistakes).toBeUndefined();
    }
  });
});
