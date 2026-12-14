import "server-only";

export const monthlyPriceCents = { plus: 500, pro: 1000 } as const;

export function checkoutPrices() {
  const key = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const plus = process.env.STRIPE_PLUS_PRICE_ID;
  const pro = process.env.STRIPE_PRO_PRICE_ID;

  if (!key || !/^(rk|sk)_(test|live)_\S+$/.test(key) ||
      !webhookSecret?.startsWith("whsec_") ||
      !plus?.startsWith("price_") || !pro?.startsWith("price_") || plus === pro) {
    return null;
  }

  return { plus, pro };
}
