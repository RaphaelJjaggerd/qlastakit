// The one-owner rule (PRD 2.3), run from Better Auth's `beforeUpdateMemberRole` and
// `beforeRemoveMember` hooks. An org has exactly one owner, set when it is created: the owner's
// membership can be neither demoted nor removed (by an admin or by the owner), and no one can be
// given the owner role. Who may change or remove other members (admin and owner yes, member no)
// is Better Auth's own permission check, which runs before these hooks.
import { APIError } from "better-auth/api";

const roles = (role: string | string[]) =>
  (Array.isArray(role) ? role : role.split(",")).map((r) => r.trim());

export function checkRoleChange(member: { role: string | string[] }, newRole: string | string[]) {
  if (roles(newRole).includes("owner")) {
    throw new APIError("BAD_REQUEST", {
      code: "owner_role_fixed",
      message: "The owner role cannot be given to anyone",
    });
  }
  if (roles(member.role).includes("owner")) {
    throw new APIError("BAD_REQUEST", {
      code: "owner_role_fixed",
      message: "The owner's role cannot be changed",
    });
  }
}

export function checkRemoval(member: { role: string | string[] }) {
  if (roles(member.role).includes("owner")) {
    throw new APIError("BAD_REQUEST", {
      code: "owner_role_fixed",
      message: "The owner cannot be removed",
    });
  }
}
