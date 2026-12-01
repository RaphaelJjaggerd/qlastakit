// The hook backstop for the one-owner rule. Better Auth refuses most of these first, so the
// API tests cannot reach these branches; the functions are pure and checked here directly.
import { describe, expect, it } from "vitest";
import { checkRemoval, checkRoleChange } from "./member-rules";

const codeOf = (fn: () => void) => {
  try {
    fn();
  } catch (e) {
    return (e as { body?: { code?: string } }).body?.code;
  }
  return undefined;
};

describe("member rules", () => {
  it("refuses giving the owner role, as a string or a list", () => {
    expect(codeOf(() => checkRoleChange({ role: "member" }, "owner"))).toBe("owner_role_fixed");
    expect(codeOf(() => checkRoleChange({ role: "member" }, ["admin", "owner"]))).toBe(
      "owner_role_fixed",
    );
  });

  it("refuses changing an owner's role", () => {
    expect(codeOf(() => checkRoleChange({ role: "owner" }, "member"))).toBe("owner_role_fixed");
  });

  it("refuses removing an owner", () => {
    expect(codeOf(() => checkRemoval({ role: "admin,owner" }))).toBe("owner_role_fixed");
  });

  it("allows an admin/member change and removing a non-owner", () => {
    expect(codeOf(() => checkRoleChange({ role: "member" }, "admin"))).toBeUndefined();
    expect(codeOf(() => checkRemoval({ role: "member" }))).toBeUndefined();
  });
});
