// Personal org (PRD 2.3): a new user has exactly one personal org, and every new session starts
// active in it.
import { member, organization, session, user } from "@qlastakit/db";
import { and, eq } from "drizzle-orm";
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

  it("gives two users with the same name separate orgs with different slugs", async () => {
    const a = await sessionOf((await signUpUser(app.baseUrl)).cookie);
    const b = await sessionOf((await signUpUser(app.baseUrl)).cookie);
    expect(a.session.activeOrganizationId).not.toBe(b.session.activeOrganizationId);

    const slugs = await db()
      .select({ slug: organization.slug })
      .from(organization)
      .where(eq(organization.personal, true));
    expect(new Set(slugs.map((s) => s.slug)).size).toBe(slugs.length);
  });

  it("makes one org when called twice at once for the same user", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const { user: me } = await sessionOf(cookie);
    const [row] = await db().select().from(user).where(eq(user.id, me.id));

    const ids = await Promise.all([ensurePersonalOrg(db(), row!), ensurePersonalOrg(db(), row!)]);
    expect(ids[0]).toBe(ids[1]);
    expect(await orgsOf(me.id)).toHaveLength(1);
  });

  it("sets the active org on the stored session row", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const { user: me } = await sessionOf(cookie);
    const [org] = await orgsOf(me.id);
    const rows = await db()
      .select({ active: session.activeOrganizationId })
      .from(session)
      .where(and(eq(session.userId, me.id)));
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
    expect(res.ok).toBe(false);
    const [still] = await db()
      .select()
      .from(organization)
      .where(eq(organization.id, current.activeOrganizationId!));
    expect(still).toBeDefined();
  });
});
