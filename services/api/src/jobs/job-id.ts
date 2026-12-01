import { createHash } from "node:crypto";

// Fixed namespace for turning a caller's key into a job id.
const KEY_NAMESPACE = "6f1d7a52-3c5e-4b8e-9a41-2d7c0e5b9f13";

// UUID v5 (name-based): the same key always gives the same job id. pg-boss job ids must be
// UUIDs, and the id doubles as an adapter's idempotency key, so a caller's key (any string,
// an email key or a Stripe event id) never reaches a path.
export function jobIdForKey(key: string): string {
  const hash = createHash("sha1")
    .update(Buffer.from(KEY_NAMESPACE.replace(/-/g, ""), "hex"))
    .update(key)
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
