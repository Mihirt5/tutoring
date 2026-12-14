import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mock = vi.hoisted(() => ({
  user: vi.fn(), account: vi.fn(), subscriptions: vi.fn(), checkout: vi.fn(),
  sessions: vi.fn(), expire: vi.fn(), price: vi.fn(),
}));
vi.mock("@/lib/billing/server", () => ({
  billingEnvironment: () => "live", currentUser: mock.user, billingAccount: mock.account, adminClient: vi.fn(),
  stripeClient: () => ({
    subscriptions: { list: mock.subscriptions },
    checkout: { sessions: { create: mock.checkout, list: mock.sessions, expire: mock.expire } },
    prices: { retrieve: mock.price },
  }),
  privateJson: (data: unknown, status = 200) => Response.json(data, { status }),
  sameOrigin: (req: Request) => req.headers.get("origin") === new URL(req.url).origin,
}));
import { POST } from "@/app/api/billing/checkout/route";
const request = (body: unknown = { tier: "plus", price: "attacker-price", customer: "attacker-customer" }) => new Request("https://lucidmath.org/api/billing/checkout", { method: "POST", headers: { Origin: "https://lucidmath.org", "Content-Type": "application/json" }, body: JSON.stringify(body) });
describe("checkout ownership and pricing", () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.stubEnv("STRIPE_PLUS_PRICE_ID", "price_plus"); vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro");
    vi.stubEnv("STRIPE_SECRET_KEY", "rk_test_placeholder");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_placeholder");
    mock.user.mockResolvedValue({ id: "u", email: "student@example.test" });
    mock.account.mockResolvedValue({ customer_id: "cus_owned", blocked: false });
    mock.subscriptions.mockResolvedValue({ data: [] }); mock.checkout.mockResolvedValue({ url: "https://checkout.stripe.com/test" });
    mock.sessions.mockResolvedValue({ data: [] });
    mock.price.mockImplementation(async (id: string) => ({
      active: true, currency: "usd", unit_amount: id === "price_plus" ? 500 : 1000,
      recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    }));
  });
  afterEach(() => vi.unstubAllEnvs());
  it("requires a verified user", async () => {
    mock.user.mockResolvedValue(null); expect((await POST(request())).status).toBe(401); expect(mock.checkout).not.toHaveBeenCalled();
  });
  it("ignores injected price/customer IDs and uses configured ownership", async () => {
    expect((await POST(request())).status).toBe(200);
    expect(mock.checkout).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_owned", line_items: [{ price: "price_plus", quantity: 1 }], mode: "subscription" }), expect.objectContaining({ idempotencyKey: expect.any(String) }));
    expect(mock.checkout.mock.calls[0][0]).not.toHaveProperty("payment_method_types");
  });
  it("sends existing subscribers to management rather than selling a duplicate", async () => {
    mock.subscriptions.mockResolvedValue({ data: [{ status: "active" }] });
    expect((await POST(request())).status).toBe(409); expect(mock.checkout).not.toHaveBeenCalled();
  });
  it("does not create a checkout with missing prices", async () => {
    vi.stubEnv("STRIPE_PLUS_PRICE_ID", ""); expect((await POST(request())).status).toBe(503); expect(mock.checkout).not.toHaveBeenCalled();
  });
  it("makes retry requests with identical Stripe parameters for the same checkout", async () => {
    expect((await POST(request())).status).toBe(200);
    expect((await POST(request())).status).toBe(200);
    expect(mock.checkout.mock.calls[1]).toEqual(mock.checkout.mock.calls[0]);
  });
  it("reuses an open checkout for the selected price", async () => {
    const url = "https://checkout.stripe.com/existing";
    mock.sessions.mockResolvedValue({ data: [{ id: "cs_open", status: "open", metadata: { price_id: "price_plus" }, url }] });
    const response = await POST(request());
    expect(await response.json()).toEqual({ url });
    expect(mock.checkout).not.toHaveBeenCalled();
  });
  it("expires the old checkout before starting one for the other plan", async () => {
    mock.sessions.mockResolvedValue({ data: [{ id: "cs_old", status: "open", metadata: { price_id: "price_pro" } }] });
    expect((await POST(request())).status).toBe(200);
    expect(mock.expire).toHaveBeenCalledBefore(mock.checkout);
    expect(mock.expire).toHaveBeenCalledWith("cs_old");
  });
  it("refuses to sell a recurring price that differs from the advertised price", async () => {
    mock.price.mockResolvedValue({ active: true, currency: "usd", unit_amount: 800, recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } });
    expect((await POST(request())).status).toBe(503);
    expect(mock.checkout).not.toHaveBeenCalled();
  });
  it("requires a webhook secret before allowing a purchase", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    expect((await POST(request())).status).toBe(503);
    expect(mock.checkout).not.toHaveBeenCalled();
  });
});
