// The org context every product function takes (PRD 2.3, 3.1). The API builds it from the
// session; core checks membership, so a stale session cannot reach a removed org's data.
import { member, type Db } from "@qlastakit/db";
import { and, eq } from "drizzle-orm";
import { CodedError } from "./errors";

export interface OrgContext {
  userId: string;
  /** The session's active org; null when the session has none. */
  orgId: string | null;
}

/** Returns the org id once the user is known to be a member; throws a coded error otherwise. */
export async function requireOrg(db: Db, ctx: OrgContext): Promise<string> {
  if (!ctx.orgId) throw new CodedError("no_active_org", "No active organization");
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, ctx.orgId), eq(member.userId, ctx.userId)))
    .limit(1);
  if (!row) throw new CodedError("not_a_member", "You are not a member of this organization");
  return ctx.orgId;
}
