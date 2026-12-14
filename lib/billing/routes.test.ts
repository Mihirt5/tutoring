import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ currentUser: vi.fn(), userTier: vi.fn(), consumeUsage: vi.fn() }));
vi.mock("@/lib/billing/server", () => ({
  ...mock,
  sameOrigin: (req: Request) => req.headers.get("origin") === new URL(req.url).origin,
  privateJson: (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } }),
}));
vi.mock("@/content/problems/server", () => ({ problemById: new Map([["test", { solution: "Protected proof" }]]) }));
import { GET as solution } from "@/app/api/problems/[id]/solution/route";
import { POST as contest } from "@/app/api/contests/start/route";
const params = { params: Promise.resolve({ id: "test" }) };

describe("paid endpoint enforcement", () => {
  beforeEach(() => { vi.resetAllMocks(); mock.currentUser.mockResolvedValue({ id: "u" }); mock.userTier.mockResolvedValue("plus"); mock.consumeUsage.mockResolvedValue(true); });
  it("rejects anonymous solution requests without leaking a proof", async () => {
    mock.currentUser.mockResolvedValue(null);
    const res = await solution(new Request("https://lucidmath.org/test"), params);
    expect(res.status).toBe(401); expect(await res.text()).not.toContain("Protected proof");
  });
  it("rejects free accounts even when they call the endpoint directly", async () => {
    mock.userTier.mockResolvedValue("free");
    expect((await solution(new Request("https://lucidmath.org/test"), params)).status).toBe(403);
  });
  it("returns paid solutions privately and never caches them publicly", async () => {
    const res = await solution(new Request("https://lucidmath.org/test"), params);
    expect(res.status).toBe(200); expect(await res.json()).toEqual({ solution: "Protected proof" });
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
  it("fails closed on billing outages", async () => {
    mock.userTier.mockRejectedValue(new Error("unreachable"));
    expect((await solution(new Request("https://lucidmath.org/test"), params)).status).toBe(503);
  });
  it("rejects cross-origin contest starts before spending quota", async () => {
    const res = await contest(new Request("https://lucidmath.org/api/contests/start", { method: "POST", headers: { Origin: "https://evil.test" } }));
    expect(res.status).toBe(403); expect(mock.consumeUsage).not.toHaveBeenCalled();
  });
  it("blocks another contest when the server's quota is exhausted", async () => {
    mock.consumeUsage.mockResolvedValue(false);
    const res = await contest(new Request("https://lucidmath.org/api/contests/start", { method: "POST", headers: { Origin: "https://lucidmath.org", "Content-Type": "application/json" }, body: JSON.stringify({ trackId: "amc10" }) }));
    expect(res.status).toBe(429);
    expect(mock.consumeUsage).toHaveBeenCalledWith("u", "contest-week", expect.any(String), 1);
  });
});
