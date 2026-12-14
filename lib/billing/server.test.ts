import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ account: vi.fn(), subscriptions: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("stripe", () => ({ default: class { subscriptions = { list: mock.subscriptions }; } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mock.account }) }) }) }) }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
import { billingEnvironment, userTier } from "./server";

describe("authoritative subscription access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("STRIPE_SECRET_KEY", "unit-test-placeholder");
    vi.stubEnv("STRIPE_PLUS_PRICE_ID", "price_plus"); vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-placeholder");
    mock.account.mockResolvedValue({ data: { customer_id: "cus_test", blocked: false }, error: null });
  });
  it("keeps sandbox ownership and quotas separate from live billing", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", ["sk", "test", "placeholder"].join("_"));
    expect(billingEnvironment()).toBe("sandbox");
    vi.stubEnv("STRIPE_SECRET_KEY", ["rk", "live", "placeholder"].join("_"));
    expect(billingEnvironment()).toBe("live");
  });
  it.each(["past_due", "unpaid", "incomplete", "canceled", "paused"])("does not grant access to a %s subscription", async status => {
    mock.subscriptions.mockResolvedValue({ data: [{ status, items: { data: [{ price: { id: "price_pro" } }] } }] });
    expect(await userTier("u")).toBe("free");
  });
  it("keeps a canceled old subscription from downgrading an active new plan", async () => {
    mock.subscriptions.mockResolvedValue({ data: [
      { status: "canceled", items: { data: [{ price: { id: "price_pro" } }] } },
      { status: "active", items: { data: [{ price: { id: "price_plus" } }] } },
    ] });
    expect(await userTier("u")).toBe("plus");
  });
  it("does not recognize unrelated Stripe products as paid plans", async () => {
    mock.subscriptions.mockResolvedValue({ data: [{ status: "active", items: { data: [{ price: { id: "price_other" } }] } }] });
    expect(await userTier("u")).toBe("free");
  });
  it("keeps a manually blocked billing account free", async () => {
    mock.account.mockResolvedValue({ data: { customer_id: "cus_test", blocked: true }, error: null });
    expect(await userTier("u")).toBe("free"); expect(mock.subscriptions).not.toHaveBeenCalled();
  });
});
