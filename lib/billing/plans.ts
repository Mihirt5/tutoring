export type Tier = "free" | "plus" | "pro";
export const FREE_COACH_MESSAGES_PER_DAY = 10;

export function tierForPrice(priceId: string, plus?: string, pro?: string): Tier {
  if (pro && priceId === pro) return "pro";
  if (plus && priceId === plus) return "plus";
  return "free";
}

export function highestTier(tiers: Tier[]): Tier {
  return tiers.includes("pro") ? "pro" : tiers.includes("plus") ? "plus" : "free";
}

export function periodStart(tier: Tier, now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (tier === "free") date.setUTCDate(1);
  else date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function safeNext(value: unknown, fallback = "/learn"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x1f]/.test(value)) return fallback;
  return value;
}
