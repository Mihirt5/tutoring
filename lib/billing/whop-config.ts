import "server-only";

export const whopApiVersion = "2026-12-13";

export function usesWhop() {
  return process.env.BILLING_PROVIDER === "whop";
}

export function whopEnvironment() {
  return process.env.WHOP_ENVIRONMENT === "live" ? "live" : "sandbox";
}

export function whopConfig() {
  if (!usesWhop()) return null;
  const environment = process.env.WHOP_ENVIRONMENT;
  const apiKey = process.env.WHOP_API_KEY;
  const secret = process.env.WHOP_WEBHOOK_SECRET;
  const account = process.env.WHOP_ACCOUNT_ID;
  const plus = process.env.WHOP_PLUS_PLAN_ID;
  const pro = process.env.WHOP_PRO_PLAN_ID;
  if (
    (environment !== "live" && environment !== "sandbox") ||
    !apiKey || !secret?.startsWith("ws_") ||
    !account || !/^biz_[A-Za-z0-9]+$/.test(account) ||
    !plus || !/^plan_[A-Za-z0-9]+$/.test(plus) ||
    !pro || !/^plan_[A-Za-z0-9]+$/.test(pro) || plus === pro
  ) return null;

  const sandbox = environment === "sandbox";
  return {
    environment, account, apiKey, secret, plans: { plus, pro },
    apiOrigin: sandbox ? "https://sandbox-api.whop.com" : "https://api.whop.com",
    siteOrigin: sandbox ? "https://sandbox.whop.com" : "https://whop.com",
  };
}

export type WhopConfig = NonNullable<ReturnType<typeof whopConfig>>;
