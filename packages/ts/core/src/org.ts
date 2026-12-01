// The org context every product function takes (PRD 2.3, 3.1). The API builds it from the
// session; core checks membership, so a stale session cannot reach a removed org's data.
import { member, type Db } from "@qlastakit/db";
import { and, eq } from "drizzle-orm";
import { CodedError } from "./errors";

/** The roles a member can hold (PRD 2.3). */
export type Role = "owner" | "admin" | "member";

export interface OrgContext {
  userId: string;
  /** The session's active org; null when the session has none. */
  orgId: string | null;
}

/** Returns the org id once the user is known to be a member; throws a coded error otherwise. */
export async function requireOrg(db: Db, ctx: OrgContext): Promise<string> {
  return (await requireOrgRole(db, ctx)).orgId;
}

/**
 * Like `requireOrg`, and when `allowed` is given the member's role must be one of them,
 * else a coded `forbidden`. Returns the org id and the role.
 */
export async function requireOrgRole(
  db: Db,
  ctx: OrgContext,
  allowed?: readonly Role[],
): Promise<{ orgId: string; role: string }> {
  if (!ctx.orgId) throw new CodedError("no_active_org", "No active organization");
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, ctx.orgId), eq(member.userId, ctx.userId)))
    .limit(1);
  if (!row) throw new CodedError("not_a_member", "You are not a member of this organization");
  if (allowed && !allowed.includes(row.role as Role)) {
    throw new CodedError("forbidden", "Your role cannot do this");
  }
  return { orgId: ctx.orgId, role: row.role };
}
