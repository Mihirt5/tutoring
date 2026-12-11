# Login and billing rollout

## Current production blockers

The Vercel project points to Supabase project `bshspapnwaxarcgbdqtr`. The dashboard confirmed it was paused. Restoration completed on December 11, 2026; the dashboard showed Healthy and the authenticated auth health endpoint returned HTTP 200. Resume or restore that project in Supabase before testing login; if it was deleted, restore its user database rather than silently replacing existing accounts. A frontend error-message change cannot restore a paused or deleted backend.

Vercel currently has Supabase credentials but no Stripe credentials or AI Gateway key. This branch must not be considered a working production payment integration until the steps below are completed and verified. No live purchases were made during development.

## Configuration

1. Recover the existing Supabase project and verify a real account can log in. The app supports the newer `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as well as the legacy anon key. Set Supabase Site URL to `https://www.lucidmath.org` and allow the `/auth/confirm` redirect for production and the intended preview environment.
2. Apply `supabase/migrations/0002_billing.sql` to the existing database. Apply `0001_init.sql` only for an empty database. The new tables use RLS; billing writes and the atomic quota function are service-role only.
3. Recover the existing Stripe account and use its existing Plus and Pro monthly prices if they match $5 and $10. Configure `STRIPE_PLUS_PRICE_ID`, `STRIPE_PRO_PRICE_ID`, and a server-only restricted API key in `STRIPE_SECRET_KEY`. The key needs Customer read/write, Subscription read, Checkout Session write, Billing Portal Session write, and Charge read for risk-event processing. Store it as a sensitive Vercel environment variable. Keep sandbox and live keys, prices, and webhook secrets separate. Never commit keys.
4. Import existing customer ownership into `billing_accounts(user_id, environment, customer_id)` using verified Supabase user-to-Stripe-customer mappings. Do not infer ownership from a client-supplied customer ID or automatically create duplicate customers for existing subscribers. This branch does not guess historical ownership.
5. Enable the Stripe Customer Portal and configure the two prices for plan changes and cancellation. Confirm proration settings with the business owner.
6. Register `/api/billing/webhook` for the event types in that handler and configure `STRIPE_WEBHOOK_SECRET`. Signature verification uses the raw request body. Events are recorded idempotently. Subscription access is read directly from Stripe, so renewal, failed-payment, cancellation, and out-of-order delivery cannot leave stale paid state. Refund, dispute, and fraud events are recorded and flagged in runtime warnings for support review; they do not automatically cancel subscriptions. Support can set `billing_accounts.blocked` after reviewing a risk case.
7. Restore `AI_GATEWAY_API_KEY` to enable the live coach. Authored hints remain available without it.
8. Review Stripe Tax and applicable registrations before launch. Automatic tax is deliberately not enabled without confirming the account's registrations and tax settings.

## Access rules

| Feature | Starter | Plus | Pro |
| --- | --- | --- | --- |
| Published curriculum and problem bank | Included | Included | Included |
| Authored problem hints | Included | Included | Included |
| Live coach messages | 10/day, UTC | Unlimited | Unlimited |
| Mock contests | 1/calendar month, UTC | 1/calendar week, Monday UTC | 1/calendar week, Monday UTC |
| Written problem-bank solutions | Locked | Included | Included |
| Detailed dashboard analytics | Locked | Included | Included |
| Deeper proof-review mode | Locked | Locked | Included |
| Competition-day guides | Locked | Locked | Included |
| Lessons explicitly marked `earlyAccess: true` | Locked | Locked | Included |

Sandbox and live customer mappings, quota counters, and webhook records are separated by an explicit environment value derived from the private Stripe key. Sandbox subscriptions can never grant live access.

The Starter coach allowance was not specified in the pricing screenshot; 10/day is the implementation default and is now disclosed on the pricing page. Contest attempts are consumed at start, including abandoned attempts. Quotas are server-side and atomic. Published course examples and practice explanations stay free as part of the full curriculum. No lesson has been newly marked as early access, and no published free lesson was moved behind Pro.

Pro proof review has an expanded response budget and proof-specific instructions. Dedicated queue priority is not implemented; the pre-existing pricing claim about priority requires a separately configured serving/queue policy before it can be verified.

Only configured active/trialing Stripe prices grant paid access. A successful Checkout redirect never grants access. New purchases are prevented while a non-terminal subscription exists; existing customers use the portal. Failures to verify identity, subscription, or quota fail closed. Basic curriculum and basic progress remain available.

The public problem catalog is generated without solutions, alternative solutions, or common-mistake explanations. Only the authenticated paid solution endpoint imports the full source. Run `npm run problems:public` after editing authored bank problems; `prebuild` regenerates it automatically. This protects served content, but the GitHub repository is public and still contains the authored source text.

## Verification before merging/deploying

Run unit tests, type checking, and the production build. In a Stripe sandbox with its own Supabase test database, verify anonymous/free requests cannot retrieve paid solutions; confirm all three plan boundaries, duplicate-click checkout behavior, checkout cancellation, an actual successful sandbox payment, portal upgrade/downgrade/cancel, renewal failure, and cancellation at period end. Verify signed webhook replay and invalid signatures. Test concurrent quota requests against PostgreSQL and confirm the quota function cannot be called as anon/authenticated. Test a pre-existing imported subscriber so the rollout does not accidentally ask them to pay twice.

After deployment, verify Supabase login on the custom domain and inspect webhook deliveries. Do not claim end-to-end production validation from mocked unit tests alone.

## Sandbox preparation status

The user selected Stripe sandbox account `acct_1SOAbL3wvJJcRNxD` (New business sandbox). Its existing catalog had only an unrelated $50/month test price and no subscriptions. New prices were created:

- Plus: `price_1UlPEa3wvJJcRNxDbYWGqIp8`, $5/month USD, lookup key `lucid_plus_monthly`.
- Pro: `price_1UlPEk3wvJJcRNxDRRnglOmL`, $10/month USD, lookup key `lucid_pro_monthly`.

These two price IDs are configured only for the Vercel preview branch `fix/login-and-stripe-paywall`. The private sandbox key has not been saved: automatic approval review requires explicit user permission for that credential transfer. No live Stripe variables were set.

The schema and quota assertions ran successfully in PostgreSQL inside a rolled-back transaction: the first quota claim succeeds, a second claim at the limit is denied, sandbox claims do not consume live quota, anon/authenticated cannot execute the quota function, and all billing tables have RLS. The subsequent migration submission did not apply successfully; a read-only REST check still returned PGRST205 for billing_accounts. Apply the migration once through a working database connection, then verify its recorded name and table permissions before testing checkout. No test usage rows or test user accounts were retained from the transaction check.
