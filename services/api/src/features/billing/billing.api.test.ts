// Billing on the fake adapter (PRD 2.4): checkout role limits, the already-subscribed refusal,
// repeat one-time purchases and org isolation. Purchases are seeded through core's
// recordPurchase, the same function the webhook jobs call (3.1b).
import { createDb, type Db } from "@qlastakit/db";
import { currentPlan, recordPurchase } from "@qlastakit/core";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrg, postAuthed, signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";
import { testUrl } from "../../../test/urls";

let app: Awaited<ReturnType<typeof startApp>>;
let db: Db;
const sql = postgres(testUrl, { max: 1, onnotice: () => {} });
beforeAll(async () => {
  app = await startApp();
  db = createDb(testUrl);
});
afterAll(async () => {
  await app.close();
  await sql.end();
});

const billing = (cookie: string) => fetch(`${app.baseUrl}/billing`, { headers: { cookie } });
const checkout = (cookie: string, planId: string) =>
  postAuthed(app.baseUrl, cookie, "/billing/checkout", { planId });
const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

// A user who owns a fresh org that is active on their session.
async function ownerOfNewOrg(name: string) {
  const { cookie, email } = await signUpUser(app.baseUrl);
  const org = await createOrg(app.baseUrl, cookie, name);
  const set = await postAuthed(app.baseUrl, cookie, "/auth/organization/set-active", {
    organizationId: org.body.id,
  });
  expect(set.status).toBe(200);
  return { cookie, email, orgId: org.body.id! };
}

// A second user who is a member of `orgId` with `role`, with that org active.
async function joinAs(orgId: string, role: string) {
  const { cookie, email } = await signUpUser(app.baseUrl);
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  await sql`insert into member (organization_id, user_id, role) values (${orgId}, ${u!.id}, ${role})`;
  const set = await postAuthed(app.baseUrl, cookie, "/auth/organization/set-active", {
    organizationId: orgId,
  });
  expect(set.status).toBe(200);
  return cookie;
}

const seedPro = (organizationId: string, status = "active") =>
  recordPurchase(db, {
    kind: "subscription",
    organizationId,
    planId: "pro_monthly",
    subscriptionId: `sub_${randomUUID()}`,
    status,
  });
const seedOneTime = (organizationId: string) =>
  recordPurchase(db, {
    kind: "one_time",
    organizationId,
    planId: "one_time",
    checkoutSessionId: `cs_${randomUUID()}`,
  });

describe("checkout", () => {
  it("lets an owner start a checkout for each plan and creates one customer for the org", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("owner-org");
    for (const planId of ["pro_monthly", "pro_yearly", "one_time"]) {
      const res = await checkout(cookie, planId);
      expect(res.status).toBe(201);
      expect(((await res.json()) as { url: string }).url).toContain(planId);
    }
    const rows = await sql`select 1 from stripe_customers where organization_id = ${orgId}`;
    expect(rows).toHaveLength(1);
  });

  it("lets an admin check out and refuses a member with forbidden", async () => {
    const { orgId } = await ownerOfNewOrg("roles-org");
    const admin = await joinAs(orgId, "admin");
    const member = await joinAs(orgId, "member");
    expect((await checkout(admin, "pro_monthly")).status).toBe(201);
    const refused = await checkout(member, "pro_monthly");
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe("forbidden");
    expect((await checkout(member, "one_time")).status).toBe(403);
  });

  it("lets an owner and an admin read billing and refuses a member with forbidden", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("read-org");
    const admin = await joinAs(orgId, "admin");
    const member = await joinAs(orgId, "member");
    expect((await billing(cookie)).status).toBe(200);
    expect((await billing(admin)).status).toBe(200);
    const refused = await billing(member);
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe("forbidden");
  });

  it("refuses Pro with already_subscribed when an active subscription is seeded", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("subscribed-org");
    await seedPro(orgId);
    for (const planId of ["pro_monthly", "pro_yearly"]) {
      const res = await checkout(cookie, planId);
      expect(res.status).toBe(409);
      expect(await errorCode(res)).toBe("already_subscribed");
    }
  });

  it("allows Pro again once the subscription is canceled", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("canceled-org");
    await seedPro(orgId, "canceled");
    expect((await checkout(cookie, "pro_monthly")).status).toBe(201);
  });

  it("does not refuse a second one-time checkout by the same org, even after a purchase", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("twice-org");
    expect((await checkout(cookie, "one_time")).status).toBe(201);
    await seedOneTime(orgId);
    expect((await checkout(cookie, "one_time")).status).toBe(201);
    await seedPro(orgId);
    expect((await checkout(cookie, "one_time")).status).toBe(201);
  });

  it.each([{}, { planId: "enterprise" }])(
    "answers validation_error to the bad body %j",
    async (body) => {
      const { cookie } = await ownerOfNewOrg("bad-body");
      const res = await postAuthed(app.baseUrl, cookie, "/billing/checkout", body);
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe("validation_error");
    },
  );

  it("answers unauthenticated without a session", async () => {
    const res = await fetch(`${app.baseUrl}/billing`);
    expect(res.status).toBe(401);
  });
});

describe("portal", () => {
  const portal = (cookie: string) => postAuthed(app.baseUrl, cookie, "/billing/portal", {});

  it("gives an owner and an admin a portal url once the org has a customer", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("portal-org");
    const admin = await joinAs(orgId, "admin");
    expect((await checkout(cookie, "pro_monthly")).status).toBe(201);
    for (const c of [cookie, admin]) {
      const res = await portal(c);
      expect(res.status).toBe(201);
      expect(((await res.json()) as { url: string }).url).toContain(
        "/settings/billing?fake_portal=1",
      );
    }
  });

  it("refuses a member with forbidden", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("portal-roles");
    const member = await joinAs(orgId, "member");
    expect((await checkout(cookie, "pro_monthly")).status).toBe(201);
    const refused = await portal(member);
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe("forbidden");
  });

  it("answers not_found before any checkout created a customer", async () => {
    const { cookie } = await ownerOfNewOrg("portal-none");
    const res = await portal(cookie);
    expect(res.status).toBe(404);
    expect(await errorCode(res)).toBe("not_found");
  });

  it("answers unauthenticated without a session", async () => {
    const res = await fetch(`${app.baseUrl}/billing/portal`, { method: "POST" });
    expect(res.status).toBe(401);
  });
});

describe("billing data", () => {
  it("is free with no purchases, pro once a subscription is active, and lists every purchase", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("data-org");
    const before = (await (await billing(cookie)).json()) as {
      currentPlan: string;
      plans: unknown[];
    };
    expect(before.currentPlan).toBe("free");
    expect(before.plans).toHaveLength(3);
    await seedOneTime(orgId);
    await seedOneTime(orgId);
    await seedPro(orgId, "past_due");
    const after = (await (await billing(cookie)).json()) as {
      currentPlan: string;
      purchases: { kind: string }[];
    };
    expect(after.currentPlan).toBe("pro");
    expect(after.purchases.map((p) => p.kind).sort()).toEqual([
      "one_time",
      "one_time",
      "subscription",
    ]);
  });

  it.each(["incomplete", "canceled", "unpaid", "paused"])(
    "is free while the status is %s",
    async (status) => {
      const { cookie, orgId } = await ownerOfNewOrg("status-org");
      await seedPro(orgId, status);
      expect(((await (await billing(cookie)).json()) as { currentPlan: string }).currentPlan).toBe(
        "free",
      );
    },
  );

  it("isolates purchases by org: one org's purchases and plan never reach another", async () => {
    const a = await ownerOfNewOrg("org-a");
    const b = await ownerOfNewOrg("org-b");
    await seedPro(a.orgId);
    await seedOneTime(a.orgId);
    const forB = (await (await billing(b.cookie)).json()) as {
      currentPlan: string;
      purchases: unknown[];
    };
    expect(forB.currentPlan).toBe("free");
    expect(forB.purchases).toEqual([]);
    // B can still check out Pro: A's subscription is not B's.
    expect((await checkout(b.cookie, "pro_monthly")).status).toBe(201);
    const forA = (await (await billing(a.cookie)).json()) as { purchases: unknown[] };
    expect(forA.purchases).toHaveLength(2);
  });

  it("currentPlan is free, pro once a subscription is trialing, free again once canceled", async () => {
    const { orgId, email } = await ownerOfNewOrg("plan-org");
    const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
    const ctx = { userId: u!.id, orgId };
    expect(await currentPlan(db, ctx)).toBe("free");
    const sub = {
      kind: "subscription",
      organizationId: orgId,
      planId: "pro_monthly",
      subscriptionId: `sub_${randomUUID()}`,
    } as const;
    await recordPurchase(db, { ...sub, status: "trialing" });
    expect(await currentPlan(db, ctx)).toBe("pro");
    await recordPurchase(db, { ...sub, status: "canceled" });
    expect(await currentPlan(db, ctx)).toBe("free");
  });

  it("refuses a session whose user is no longer a member, with not_a_member", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("left-org");
    await sql`delete from member where organization_id = ${orgId}`;
    for (const res of [await billing(cookie), await checkout(cookie, "pro_monthly")]) {
      expect(res.status).toBe(403);
      expect(await errorCode(res)).toBe("not_a_member");
    }
  });
});

describe("recordPurchase", () => {
  it("is idempotent: the same session or subscription id twice changes nothing", async () => {
    const { orgId } = await ownerOfNewOrg("idem-org");
    const one = {
      kind: "one_time",
      organizationId: orgId,
      planId: "one_time",
      checkoutSessionId: "cs_same",
    } as const;
    await recordPurchase(db, one);
    await recordPurchase(db, one);
    const sub = {
      kind: "subscription",
      organizationId: orgId,
      planId: "pro_monthly",
      subscriptionId: "sub_same",
      status: "active",
    } as const;
    await recordPurchase(db, sub);
    await recordPurchase(db, { ...sub, planId: "pro_yearly", status: "canceled" });
    const rows = await sql<{ kind: string; plan_id: string; status: string | null }[]>`
      select kind, plan_id, status from purchases where organization_id = ${orgId} order by kind`;
    expect(rows).toEqual([
      { kind: "one_time", plan_id: "one_time", status: null },
      { kind: "subscription", plan_id: "pro_yearly", status: "canceled" },
    ]);
  });
});
