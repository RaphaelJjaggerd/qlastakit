import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";

let app: Awaited<ReturnType<typeof startApp>>;
let cookie = "";
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());
// Tables are emptied before every test, so each test signs up its own user.
beforeEach(async () => {
  cookie = (await signUpUser(app.baseUrl)).cookie;
});

const get = () => fetch(`${app.baseUrl}/notes`, { headers: { cookie } });
const post = (body: unknown) =>
  fetch(`${app.baseUrl}/notes`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });

describe("notes API on real Postgres", () => {
  it("starts empty", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("creates a note and lists it", async () => {
    const created = await post({ title: "first", body: "hello" });
    expect(created.status).toBe(201);
    const note = (await created.json()) as { id: string };
    expect(note).toMatchObject({ title: "first", body: "hello" });

    const listed = (await (await get()).json()) as { id: string }[];
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(note.id);
  });

  it("rejects an invalid note with the coded error shape", async () => {
    const res = await post({ title: "" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("leaves a note behind for the next test", async () => {
    const res = await post({ title: "leftover" });
    expect(res.status).toBe(201);
  });

  it("does not see the previous test's note", async () => {
    const listed = await (await get()).json();
    expect(listed).toEqual([]);
  });
});

describe("notes need a session", () => {
  it("answers 401 unauthenticated to a request with no cookie", async () => {
    const list = await fetch(`${app.baseUrl}/notes`);
    expect(list.status).toBe(401);
    expect(((await list.json()) as { error: { code: string } }).error.code).toBe("unauthenticated");
    const create = await fetch(`${app.baseUrl}/notes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "nope" }),
    });
    expect(create.status).toBe(401);
  });

  it("answers 401 to a cookie that is not a session", async () => {
    const res = await fetch(`${app.baseUrl}/notes`, {
      headers: { cookie: "better-auth.session_token=garbage" },
    });
    expect(res.status).toBe(401);
  });
});
