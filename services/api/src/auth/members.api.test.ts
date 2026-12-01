// Members and roles (PRD 2.3): each role's limits, member removal, the one-owner rule, and the
// coded not-a-member error for a removed member's next request.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrg, postAuthed, signUpUser } from "../../test/auth";
import { startApp } from "../../test/harness";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

type Body = { code?: string; error?: { code?: string } };
const call = async (cookie: string, path: string, body: unknown) => {
  const res = await postAuthed(app.baseUrl, cookie, `/auth/organization/${path}`, body);
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Body };
};

// An org with an owner, an admin and a member, all signed in; `memberIds` are their member ids.
async function team() {
  const owner = await signUpUser(app.baseUrl);
  const admin = await signUpUser(app.baseUrl);
  const plain = await signUpUser(app.baseUrl);
  const orgId = (await createOrg(app.baseUrl, owner.cookie, "team")).body.id!;
  for (const [user, role] of [
    [admin, "admin"],
    [plain, "member"],
  ] as const) {
    const sent = await call(owner.cookie, "invite-member", {
      email: user.email,
      role,
      organizationId: orgId,
    });
    const invitationId = (sent.body as { id: string }).id;
    expect((await call(user.cookie, "accept-invitation", { invitationId })).status).toBe(200);
  }
  const res = await fetch(`${app.baseUrl}/auth/organization/list-members?organizationId=${orgId}`, {
    headers: { cookie: owner.cookie },
  });
  const list = ((await res.json()) as { members: { id: string; role: string }[] }).members;
  const idOf = (role: string) => list.find((m) => m.role === role)!.id;
  return {
    owner,
    admin,
    plain,
    orgId,
    ids: { owner: idOf("owner"), admin: idOf("admin"), member: idOf("member") },
  };
}

const setRole = (cookie: string, orgId: string, memberId: string, role: string) =>
  call(cookie, "update-member-role", { memberId, role, organizationId: orgId });
const remove = (cookie: string, orgId: string, memberId: string) =>
  call(cookie, "remove-member", { memberIdOrEmail: memberId, organizationId: orgId });

describe("members and roles", () => {
  it("lets the owner and an admin change a member's role", async () => {
    const t = await team();
    const roleOf = async (id: string) => {
      const res = await fetch(
        `${app.baseUrl}/auth/organization/list-members?organizationId=${t.orgId}`,
        { headers: { cookie: t.owner.cookie } },
      );
      const list = ((await res.json()) as { members: { id: string; role: string }[] }).members;
      return list.find((m) => m.id === id)?.role;
    };
    expect((await setRole(t.owner.cookie, t.orgId, t.ids.member, "admin")).status).toBe(200);
    expect(await roleOf(t.ids.member)).toBe("admin");
    expect((await setRole(t.admin.cookie, t.orgId, t.ids.member, "member")).status).toBe(200);
    expect(await roleOf(t.ids.member)).toBe("member");
  });

  it("refuses a member changing roles or removing anyone", async () => {
    const t = await team();
    expect((await setRole(t.plain.cookie, t.orgId, t.ids.admin, "member")).status).toBe(403);
    const removal = await remove(t.plain.cookie, t.orgId, t.ids.admin);
    expect([removal.status, removal.body.code]).toEqual([
      401,
      "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER",
    ]);
  });

  it("refuses an admin demoting or removing the owner", async () => {
    const t = await team();
    const demote = await setRole(t.admin.cookie, t.orgId, t.ids.owner, "member");
    const removal = await remove(t.admin.cookie, t.orgId, t.ids.owner);
    expect([demote.status, demote.body.code]).toEqual([
      403,
      "YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER",
    ]);
    expect([removal.status, removal.body.code]).toEqual([
      400,
      "YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER",
    ]);
  });

  it("refuses the owner demoting or removing themselves", async () => {
    const t = await team();
    const demote = await setRole(t.owner.cookie, t.orgId, t.ids.owner, "admin");
    const removal = await remove(t.owner.cookie, t.orgId, t.ids.owner);
    expect([demote.status, demote.body.code]).toEqual([
      400,
      "YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER",
    ]);
    expect([removal.status, removal.body.code]).toEqual([
      400,
      "YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER",
    ]);
  });

  it("refuses to make anyone owner, with owner_role_fixed", async () => {
    const t = await team();
    for (const who of [t.ids.admin, t.ids.member]) {
      const res = await setRole(t.owner.cookie, t.orgId, who, "owner");
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("owner_role_fixed");
    }
  });

  it("lets an admin remove a member, whose next request gets not_a_member", async () => {
    const t = await team();
    // The member's session has the org active; removal leaves it set (PRD 3.2).
    await call(t.plain.cookie, "set-active", { organizationId: t.orgId });
    expect((await remove(t.admin.cookie, t.orgId, t.ids.member)).status).toBe(200);
    const res = await fetch(`${app.baseUrl}/notes`, { headers: { cookie: t.plain.cookie } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as Body).error?.code).toBe("not_a_member");
  });
});
