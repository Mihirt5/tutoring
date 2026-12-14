# LucidMath billing with Whop

The existing LucidMath login and dashboard upgrade link lead to Whop Checkout when `BILLING_PROVIDER=whop`. A signed membership webhook links the purchase to the LucidMath account that opened checkout. LucidMath reads the current Whop membership for Plus and Pro access. Returning from checkout alone grants no paid access.

## Set up a sandbox

1. Use a [Whop sandbox business](https://sandbox.whop.com/dashboard/developer). Create two recurring variants in USD with a 30-day billing period, no trial, and no separate initial fee. Set the renewal price to $5 for Plus and $10 for Pro. Keep checkout behind LucidMath's signed-in upgrade flow so each purchase gets a LucidMath account reference.
2. Set `BILLING_PROVIDER=whop`, `WHOP_ENVIRONMENT=sandbox`, `WHOP_ACCOUNT_ID` to the business ID (`biz_…`), and `WHOP_PLUS_PLAN_ID` and `WHOP_PRO_PLAN_ID` to the variant IDs (`plan_…`). Put the business API key in the server-only `WHOP_API_KEY` variable. It needs `checkout_configuration:create` and `member:basic:read`. The optional `member:manage` permission enables direct links to individual memberships. Without it, customers go to their Whop orders.
3. On the existing Supabase database, run the repository migration command to apply `0003_whop_billing.sql`. Keep the server-side Supabase service-role key configured. Confirm that the Whop tables exist and only the service role can access them.
4. Create a [Whop webhook](https://docs.whop.com/developer/guides/webhooks) targeting the deployed test site's `/api/billing/whop/webhook`. Select envelope version `v1`, pin `api_version_date` to `2026-12-13`, and subscribe to `membership.activated`, `membership.updated`, and `membership.deactivated`. Whop lists `webhook_receive:memberships`, `member:basic:read`, and `member:email:read` as required delivery permissions for these events. Save the signing secret exactly as provided in `WHOP_WEBHOOK_SECRET`. The endpoint needs to accept Whop requests through any deployment protection.
5. Sign in to LucidMath with a test account. Open **Dashboard → Upgrade plan**, buy a Whop plan with a test card, and check that the webhook returns 204 and the account receives the selected tier. Check a different LucidMath account, repeat the webhook, then cancel the membership. Verify that canceling at renewal preserves access until Whop ends the subscription. The preview must continue to show **Whop test mode**.

## Launch on lucidmath.org

Use the approved live Whop business and create or verify the live Plus and Pro variants. In Vercel, set the same variables in Production with `WHOP_ENVIRONMENT=live` and the live IDs and secrets. Use `https://www.lucidmath.org/api/billing/whop/webhook` for the live webhook. Deploy after the migration and environment setup. Check the live Checkout total and successful webhook delivery without making a real purchase on someone else's behalf.

Whop handles payment method changes and cancellations in its billing portal. Confirm the seller's product, payout, and tax settings in Whop before launch. Seller identity and guardian verification belong in Whop's onboarding. [Whop Youth Safety Policy](https://whop.com/youth-safety-policy/)
