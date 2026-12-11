import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ user: vi.fn(), account: vi.fn(), subscriptions: vi.fn(), checkout: vi.fn() }));
vi.mock("@/lib/billing/server", () => ({
  billingEnvironment: () => "live", currentUser: mock.user, billingAccount: mock.account, adminClient: vi.fn(),
  stripeClient: () => ({ subscriptions: { list: mock.subscriptions }, checkout: { sessions: { create: mock.checkout } } }),
  privateJson: (data: unknown, status = 200) => Response.json(data, { status }),
  sameOrigin: (req: Request) => req.headers.get("origin") === new URL(req.url).origin,
}));
import { POST } from "@/app/api/billing/checkout/route";
const request = (body: unknown = { tier: "plus", price: "attacker-price", customer: "attacker-customer" }) => new Request("https://lucidmath.org/api/billing/checkout", { method: "POST", headers: { Origin: "https://lucidmath.org", "Content-Type": "application/json" }, body: JSON.stringify(body) });
describe("checkout ownership and pricing", () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.stubEnv("STRIPE_PLUS_PRICE_ID", "price_plus"); vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro");
    mock.user.mockResolvedValue({ id: "u", email: "student@example.test" });
    mock.account.mockResolvedValue({ customer_id: "cus_owned", blocked: false });
    mock.subscriptions.mockResolvedValue({ data: [] }); mock.checkout.mockResolvedValue({ url: "https://checkout.stripe.com/test" });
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
});
