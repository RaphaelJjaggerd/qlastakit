// Org isolation (PRD 2.3, 3.2): a note belongs to the active org of the session that wrote it.
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";
import { testUrl } from "../../../test/urls";

let app: Awaited<ReturnType<typeof startApp>>;
const sql = postgres(testUrl, { max: 1, onnotice: () => {} });
beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app.close();
  await sql.end();
});

const json = (cookie: string) => ({
  cookie,
  "content-type": "application/json",
  origin: new URL(app.baseUrl).origin,
});
const list = (cookie: string) => fetch(`${app.baseUrl}/notes`, { headers: { cookie } });
const add = (cookie: string, title: string) =>
  fetch(`${app.baseUrl}/notes`, {
    method: "POST",
    headers: json(cookie),
    body: JSON.stringify({ title }),
  });
const titles = async (cookie: string) =>
  ((await (await list(cookie)).json()) as { title: string }[]).map((n) => n.title);

// Creates an org and makes it the session's active org; returns its id.
async function createAndActivate(cookie: string, name: string) {
  const res = await fetch(`${app.baseUrl}/auth/organization/create`, {
    method: "POST",
    headers: json(cookie),
    body: JSON.stringify({ name, slug: `${name}-${Math.random().toString(16).slice(2, 10)}` }),
  });
  const org = (await res.json()) as { id: string };
  const set = await fetch(`${app.baseUrl}/auth/organization/set-active`, {
    method: "POST",
    headers: json(cookie),
    body: JSON.stringify({ organizationId: org.id }),
  });
  expect(set.status).toBe(200);
  return org.id;
}

describe("notes are scoped to the active org", () => {
  it("does not show one user's notes to another user", async () => {
    const a = (await signUpUser(app.baseUrl)).cookie;
    const b = (await signUpUser(app.baseUrl)).cookie;
    expect((await add(a, "a-secret")).status).toBe(201);
    expect(await titles(a)).toEqual(["a-secret"]);
    expect(await titles(b)).toEqual([]);
  });

  it("shows a user only the active org's notes, and switching changes the list", async () => {
    const cookie = (await signUpUser(app.baseUrl)).cookie;
    await add(cookie, "personal-note");
    await createAndActivate(cookie, "second");
    expect(await titles(cookie)).toEqual([]);
    await add(cookie, "second-note");
    expect(await titles(cookie)).toEqual(["second-note"]);
  });

  it("writes the note into the active org", async () => {
    const cookie = (await signUpUser(app.baseUrl)).cookie;
    const orgId = await createAndActivate(cookie, "target");
    await add(cookie, "where-am-i");
    const rows = await sql<{ organization_id: string }[]>`select organization_id from notes`;
    expect(rows.map((r) => r.organization_id)).toEqual([orgId]);
  });

  it("refuses a session whose user is no longer a member, with not_a_member", async () => {
    const cookie = (await signUpUser(app.baseUrl)).cookie;
    const orgId = await createAndActivate(cookie, "left");
    await sql`delete from member where organization_id = ${orgId}`;
    for (const res of [await list(cookie), await add(cookie, "x")]) {
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_a_member");
    }
  });

  it("answers no_active_org to a session with no active org", async () => {
    const cookie = (await signUpUser(app.baseUrl)).cookie;
    await sql`update session set active_organization_id = null`;
    const res = await list(cookie);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("no_active_org");
  });
});
