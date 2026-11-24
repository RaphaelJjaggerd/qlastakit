// Better Auth mounted at /api/auth: sign up, session, sign out, sign in.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signUpUser } from "../../test/auth";
import { startApp } from "../../test/harness";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const json = (body: unknown, cookie = "") => ({
  method: "POST",
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify(body),
});

describe("auth API on real Postgres", () => {
  it("signs up, reads the session, signs out and signs in again", async () => {
    const { cookie, email, password } = await signUpUser(app.baseUrl);

    const session = await fetch(`${app.baseUrl}/auth/get-session`, { headers: { cookie } });
    const body = (await session.json()) as { user: { email: string; id: string } };
    expect(body.user.email).toBe(email);
    // UUID ids (PRD 2.2)
    expect(body.user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);

    const out = await fetch(`${app.baseUrl}/auth/sign-out`, json({}, cookie));
    expect(out.status).toBe(200);
    const after = await fetch(`${app.baseUrl}/auth/get-session`, { headers: { cookie } });
    expect(await after.json()).toBeNull();

    const back = await fetch(`${app.baseUrl}/auth/sign-in/email`, json({ email, password }));
    expect(back.status).toBe(200);
    expect(back.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("refuses a wrong password and a duplicate address", async () => {
    const { email, password } = await signUpUser(app.baseUrl);
    const wrong = await fetch(
      `${app.baseUrl}/auth/sign-in/email`,
      json({ email, password: `${password}x` }),
    );
    expect(wrong.status).toBe(401);
    expect(wrong.headers.getSetCookie()).toHaveLength(0);

    const again = await fetch(
      `${app.baseUrl}/auth/sign-up/email`,
      json({ name: "Dup", email, password }),
    );
    expect(again.status).toBe(422);
    expect(((await again.json()) as { code: string }).code).toBe(
      "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
    );
  });
});
