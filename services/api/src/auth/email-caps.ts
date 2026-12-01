// Auth email caps (PRD 2.3), counters in Postgres (table auth_email_send, migration 0004).
// Per address: at most N verification and N reset emails an hour, counted per type; hitting
// it is silent (the caller answers as usual and the send is skipped and logged). Per IP: at
// most M auth emails an hour of any type; hitting it is a 429 `rate_limited`, thrown by a
// Better Auth before-hook so it comes before the route runs.
import { authEmailSend, type Db } from "@qlastakit/db";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import type { Env } from "../env";

export type EmailKind = "verification" | "reset";

// Better Auth endpoints that send an auth email. Sign-in is not here: it sends only for an
// unverified address, so its cap is applied where that send is requested (`reserveSend`).
export const EMAIL_PATHS = [
  "/sign-up/email",
  "/send-verification-email",
  "/request-password-reset",
  "/change-email",
] as const;

const HOUR_MS = 60 * 60 * 1000;
const since = () => new Date(Date.now() - HOUR_MS);

// The client IP from the one header the env trusts. Like Better Auth's own reading without
// `trustedProxies`, only a single-valued header counts; anything else is "no trustworthy IP"
// (null), which the IP cap treats as one shared bucket. Task 4.3 sets `trustedProxies` and
// must use the same setting here.
export function clientIp(headers: Headers | undefined, env: Pick<Env, "TRUSTED_IP_HEADER">) {
  const value = headers?.get(env.TRUSTED_IP_HEADER)?.trim();
  return value && !value.includes(",") ? value : null;
}

async function emailsFromIp(db: Pick<Db, "select">, ip: string | null) {
  const [row] = await db
    .select({ n: count() })
    .from(authEmailSend)
    .where(
      and(
        // A null ip never matches `=`, so the shared "unknown" bucket is counted with IS NULL.
        ip === null ? isNull(authEmailSend.ip) : eq(authEmailSend.ip, ip),
        gt(authEmailSend.createdAt, since()),
      ),
    );
  return row?.n ?? 0;
}

export async function ipCapReached(db: Db, env: Env, ip: string | null) {
  return (await emailsFromIp(db, ip)) >= env.AUTH_EMAIL_IP_MAX;
}

// Called where a send is requested. Returns "ok" and records the send when it may go ahead;
// returns the cap that was hit otherwise, and the caller skips the send. Nothing is recorded
// for a suppressed send. Check and record are one step: a transaction holds advisory locks on
// the address and the IP (taken in a fixed order, so two sends cannot deadlock) while it
// counts and inserts, so parallel requests for one address or IP queue behind each other and
// at most the cap are recorded. The before-hook's IP check is a plain count and can be passed
// by parallel requests; this check is what holds the IP cap for the emails themselves.
export async function reserveSend(
  db: Db,
  env: Env,
  send: { kind: EmailKind; address: string; ip: string | null },
): Promise<"ok" | "address-cap" | "ip-cap"> {
  const address = send.address.toLowerCase();
  return db.transaction(async (tx) => {
    const keys = [`auth-email:address:${address}`, `auth-email:ip:${send.ip ?? ""}`].sort();
    for (const key of keys) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    const [row] = await tx
      .select({ n: count() })
      .from(authEmailSend)
      .where(
        and(
          eq(authEmailSend.address, address),
          eq(authEmailSend.kind, send.kind),
          gt(authEmailSend.createdAt, since()),
        ),
      );
    if ((row?.n ?? 0) >= env.AUTH_EMAIL_ADDRESS_MAX) return "address-cap";
    if ((await emailsFromIp(tx, send.ip)) >= env.AUTH_EMAIL_IP_MAX) return "ip-cap";
    await tx.insert(authEmailSend).values({ kind: send.kind, address, ip: send.ip });
    return "ok";
  });
}
