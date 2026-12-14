import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWhopSignature(
  body: Buffer,
  headers: Headers,
  secret: string,
  now = Math.floor(Date.now() / 1000),
) {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !/^\d{1,12}$/.test(timestamp) || !signatures ||
      Math.abs(now - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", secret).update(`${id}.${timestamp}.`).update(body).digest();
  return signatures.split(/\s+/).some((value) => {
    if (!value.startsWith("v1,")) return false;
    const supplied = Buffer.from(value.slice(3), "base64");
    return supplied.length === expected.length && timingSafeEqual(expected, supplied);
  });
}
