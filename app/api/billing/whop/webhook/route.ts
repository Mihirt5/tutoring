import { z } from "zod";
import { membershipId } from "@/lib/billing/whop-client";
import { whopConfig } from "@/lib/billing/whop-config";
import { linkWhopMembership } from "@/lib/billing/whop-service";
import { verifyWhopSignature } from "@/lib/billing/whop-signature";

export const runtime = "nodejs";

const envelope = z.object({ id: z.string(), account_id: z.string().nullable(), type: z.string(), api_version: z.literal("v1"), data: z.unknown() });
const membershipEvent = z.object({ id: membershipId, variant_id: z.string() });
const supported = new Set(["membership.activated", "membership.updated", "membership.deactivated"]);

export async function POST(request: Request) {
  const config = whopConfig();
  if (!config) return new Response("Whop billing unavailable", { status: 503 });
  const body = Buffer.from(await request.arrayBuffer());
  if (!verifyWhopSignature(body, request.headers, config.secret)) {
    return new Response("Invalid signature", { status: 400 });
  }

  let event: z.infer<typeof envelope>;
  try {
    event = envelope.parse(JSON.parse(body.toString("utf8")));
    if (event.id !== request.headers.get("webhook-id")) throw new Error("Invalid event ID");
  } catch {
    return new Response("Invalid event", { status: 400 });
  }
  if (event.account_id !== config.account || !supported.has(event.type)) return new Response(null, { status: 204 });

  const data = membershipEvent.safeParse(event.data);
  if (!data.success) return new Response("Invalid membership", { status: 400 });
  if (!Object.values(config.plans).includes(data.data.variant_id)) return new Response(null, { status: 204 });
  try {
    await linkWhopMembership(config, data.data.id);
  } catch {
    return new Response("Webhook processing unavailable; retry required", { status: 503 });
  }
  return new Response(null, { status: 204 });
}
