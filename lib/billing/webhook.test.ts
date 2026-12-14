import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mock = vi.hoisted(() => ({ verify: vi.fn(), insert: vi.fn() }));
vi.mock("@/lib/billing/server", () => ({
  billingEnvironment: () => "live",
  stripeClient: () => ({ webhooks: { constructEvent: mock.verify } }),
  adminClient: () => ({ from: () => ({ insert: mock.insert }) }),
}));
import { POST } from "@/app/api/billing/webhook/route";
const request = () => new Request("https://lucidmath.org/api/billing/webhook", { method: "POST", headers: { "stripe-signature": "signature" }, body: "unaltered payload" });
describe("webhook verification and retries", () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.stubEnv("STRIPE_SECRET_KEY", "unit-test-placeholder"); vi.stubEnv("STRIPE_WEBHOOK_SECRET", "unit-test-signing-placeholder");
    mock.verify.mockReturnValue({ id: "evt_test", livemode: true, type: "checkout.session.async_payment_succeeded", data: { object: { customer: "cus_test" } } });
    mock.insert.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("verifies the original body and signature before recording an event", async () => {
    expect((await POST(request())).status).toBe(200);
    expect(mock.verify).toHaveBeenCalledWith("unaltered payload", "signature", "unit-test-signing-placeholder");
    expect(mock.insert).toHaveBeenCalledWith({ event_id: "evt_test", environment: "live", event_type: "checkout.session.async_payment_succeeded", customer_id: "cus_test" });
  });
  it("rejects invalid signatures before database access", async () => {
    mock.verify.mockImplementation(() => { throw new Error("bad signature"); });
    expect((await POST(request())).status).toBe(400); expect(mock.insert).not.toHaveBeenCalled();
  });
  it("acknowledges duplicate events safely", async () => {
    mock.insert.mockResolvedValue({ error: { code: "23505" } });
    expect((await POST(request())).status).toBe(200);
  });
  it("requests a Stripe retry when storage fails", async () => {
    mock.insert.mockResolvedValue({ error: { code: "08006" } });
    expect((await POST(request())).status).toBe(503);
  });
});
