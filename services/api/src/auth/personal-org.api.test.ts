// Personal org (PRD 2.3): a new user has exactly one personal org, and every new session starts
// active in it.
import { member, organization, session, user } from "@qlastakit/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn, signUpUser } from "../../test/auth";
import { startApp } from "../../test/harness";
import { getDb } from "../db";
import { ensurePersonalOrg } from "./personal-org";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const db = () => getDb();

async function sessionOf(cookie: string) {
  const res = await fetch(`${app.baseUrl}/auth/get-session`, { headers: { cookie } });
  return (await res.json()) as {
    session: { activeOrganizationId: string | null };
    user: { id: string };
  };
}

async function orgsOf(userId: string) {
  return db()
    .select({
      id: organization.id,
      name: organization.name,
      personal: organization.personal,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId));
}

describe("personal org", () => {
  it("gives a new user exactly one personal org, and the first session is active in it", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const { session: current, user: me } = await sessionOf(cookie);

    const orgs = await orgsOf(me.id);
    expect(orgs).toHaveLength(1);
    expect(orgs[0]).toMatchObject({ personal: true, role: "owner", name: "Test User" });
    expect(current.activeOrganizationId).toBe(orgs[0]!.id);
  });

  it("starts a later session in the same org and makes no second one", async () => {
    const { cookie, email } = await signUpUser(app.baseUrl);
    const first = await sessionOf(cookie);

    const again = await signIn(app.baseUrl, email);
    const second = await sessionOf(again.cookie);

    expect(second.session.activeOrganizationId).toBe(first.session.activeOrganizationId);
    expect(await orgsOf(first.user.id)).toHaveLength(1);
  });

  it("gives two users with the same name separate orgs, the second with a suffixed slug", async () => {
    const a = await sessionOf((await signUpUser(app.baseUrl)).cookie);
    const b = await sessionOf((await signUpUser(app.baseUrl)).cookie);
    expect(a.session.activeOrganizationId).not.toBe(b.session.activeOrganizationId);

    const slugOf = async (id: string | null) => {
      const [row] = await db()
        .select({ slug: organization.slug })
        .from(organization)
        .where(eq(organization.id, id!));
      return row!.slug;
    };
    expect(await slugOf(a.session.activeOrganizationId)).toMatch(/^test-user(-[0-9a-f]{8})?$/);
    expect(await slugOf(b.session.activeOrganizationId)).toMatch(/^test-user-[0-9a-f]{8}$/);
  });

  it("returns the personal flag through Better Auth's organization list", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await fetch(`${app.baseUrl}/auth/organization/list`, { headers: { cookie } });
    const orgs = (await res.json()) as { personal: boolean; name: string }[];
    expect(orgs).toHaveLength(1);
    expect(orgs[0]).toMatchObject({ personal: true, name: "Test User" });
  });

  describe("a user whose personal org is missing", () => {
    // Removes the org the user hook made, so the branch that finds none is what runs next.
    async function userWithoutOrg() {
      const { cookie, email } = await signUpUser(app.baseUrl);
      const { user: me } = await sessionOf(cookie);
      await db()
        .delete(organization)
        .where(eq(organization.id, (await orgsOf(me.id))[0]!.id));
      expect(await orgsOf(me.id)).toHaveLength(0);
      const [row] = await db().select().from(user).where(eq(user.id, me.id));
      return { row: row!, email, userId: me.id };
    }

    it("gets a new personal org from the session hook at sign-in", async () => {
      const { email, userId } = await userWithoutOrg();
      const again = await signIn(app.baseUrl, email);
      const { session: current } = await sessionOf(again.cookie);

      const orgs = await orgsOf(userId);
      expect(orgs).toHaveLength(1);
      expect(orgs[0]).toMatchObject({ personal: true, role: "owner" });
      expect(current.activeOrganizationId).toBe(orgs[0]!.id);
    });

    it("makes one org when called four times at once", async () => {
      const { row, userId } = await userWithoutOrg();
      // Open several pooled connections first: on a cold pool the second call waits to connect
      // and the first finishes alone, so the race never happens.
      await Promise.all(Array.from({ length: 4 }, () => db().execute(sql`select pg_sleep(0.2)`)));
      const ids = await Promise.all(Array.from({ length: 4 }, () => ensurePersonalOrg(db(), row)));
      expect(new Set(ids).size).toBe(1);
      expect(await orgsOf(userId)).toHaveLength(1);
    });
  });

  it("sets the active org on the stored session row", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const { user: me } = await sessionOf(cookie);
    const [org] = await orgsOf(me.id);
    const rows = await db()
      .select({ active: session.activeOrganizationId })
      .from(session)
      .where(eq(session.userId, me.id));
    expect(rows.map((r) => r.active)).toEqual([org!.id]);
  });

  it("refuses to delete an organization", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const { session: current } = await sessionOf(cookie);
    const res = await fetch(`${app.baseUrl}/auth/organization/delete`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ organizationId: current.activeOrganizationId }),
    });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe("ORGANIZATION_DELETION_DISABLED");
    const [still] = await db()
      .select()
      .from(organization)
      .where(eq(organization.id, current.activeOrganizationId!));
    expect(still).toBeDefined();
  });
});
