// Invite rules (PRD 2.3), run from one Better Auth `beforeCreateInvitation` hook: only the
// roles admin and member can be invited, then at most N invites per recipient address per hour
// (across orgs) and M per org per day. Counted from the invitation table, cancelled and
// accepted invites included, since each one sent an email. A cap hit is a 429 `rate_limited`;
// the inviter is a signed-in admin, so there is no account to hide. Check and insert are not
// one step: parallel invites can pass together by a request or two.
import { invitation, type Db } from "@qlastakit/db";
import { APIError } from "better-auth/api";
import { and, count, eq, gt, sql } from "drizzle-orm";
import type { Env } from "../env";

const INVITABLE_ROLES = ["admin", "member"];

export async function checkInvite(
  db: Db,
  env: Pick<Env, "INVITE_ADDRESS_HOUR_MAX" | "INVITE_ORG_DAY_MAX">,
  invite: { email: string; role: string | string[]; organizationId: string },
) {
  const roles = (Array.isArray(invite.role) ? invite.role : invite.role.split(",")).map((r) =>
    r.trim(),
  );
  if (roles.length === 0 || !roles.every((r) => INVITABLE_ROLES.includes(r))) {
    throw new APIError("BAD_REQUEST", {
      code: "invalid_invite_role",
      message: "Only the roles admin and member can be invited",
    });
  }
  const [perAddress] = await db
    .select({ n: count() })
    .from(invitation)
    .where(
      and(
        sql`lower(${invitation.email}) = ${invite.email.toLowerCase()}`,
        gt(invitation.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  const [perOrg] = await db
    .select({ n: count() })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, invite.organizationId),
        gt(invitation.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
      ),
    );
  if (
    (perAddress?.n ?? 0) >= env.INVITE_ADDRESS_HOUR_MAX ||
    (perOrg?.n ?? 0) >= env.INVITE_ORG_DAY_MAX
  ) {
    throw new APIError("TOO_MANY_REQUESTS", {
      code: "rate_limited",
      message: "Too many invitations, try again later",
    });
  }
}
