// Better Auth mounted at /api/auth: sign up, session, sign out, sign in.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  signIn,
  signUpUnverified,
  signUpUser,
  verificationLink,
  verifyEmail,
} from "../../test/auth";
import { startApp } from "../../test/harness";
import { VERIFIED_CALLBACK } from "./auth";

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

    // With verification required, Better Auth hides whether an address is taken: the second
    // sign-up looks like a first one, and sets no session.
    const again = await fetch(
      `${app.baseUrl}/auth/sign-up/email`,
      json({ name: "Dup", email, password }),
    );
    expect(again.status).toBe(200);
    expect(again.headers.getSetCookie()).toHaveLength(0);
  });
});

describe("email verification", () => {
  it("sign-up gives no session and sign-in is refused until the link is followed", async () => {
    const { email, response } = await signUpUnverified(app.baseUrl);
    expect(response.headers.getSetCookie()).toHaveLength(0);

    const refused = await signIn(app.baseUrl, email);
    expect(refused.response.status).toBe(403);
    expect(((await refused.response.json()) as { code: string }).code).toBe("EMAIL_NOT_VERIFIED");
    expect(refused.cookie).toBe("");
  });

  it("following the emailed link verifies the address, redirects to the callback and allows sign-in", async () => {
    const { email } = await signUpUnverified(app.baseUrl, undefined, VERIFIED_CALLBACK);
    const opened = await verifyEmail(app.baseUrl, email);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toContain(VERIFIED_CALLBACK);

    const { response, cookie } = await signIn(app.baseUrl, email);
    expect(response.status).toBe(200);
    expect(cookie).toContain("session_token");
  });

  // Two emails go through the job queue's polling, so allow more than the default 5 s.
  it("an unverified sign-in attempt sends a fresh link", { timeout: 20_000 }, async () => {
    const { email } = await signUpUnverified(app.baseUrl);
    const first = await verificationLink(app.baseUrl, email);
    // The token is a JWT stamped to the second; two in one second are the same link, so the
    // send dedupes on its key. Wait for the next second to get a real second email.
    await new Promise((r) => setTimeout(r, 1100));
    await signIn(app.baseUrl, email);
    const second = await verificationLink(app.baseUrl, email, first.html);
    expect(second.url).not.toBe(first.url);
    // The older link is still the same user's; either one verifies.
    expect((await fetch(second.url, { redirect: "manual" })).status).toBeLessThan(400);
    expect((await signIn(app.baseUrl, email)).response.status).toBe(200);
  });

  it("a garbage token does not verify and goes back to the callback with an error", async () => {
    const { email } = await signUpUnverified(app.baseUrl, undefined, VERIFIED_CALLBACK);
    const { url } = await verificationLink(app.baseUrl, email);
    const bad = new URL(url);
    bad.searchParams.set("token", "garbage");
    const res = await fetch(bad, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/[?&]error=INVALID_TOKEN(&|$)/);
    expect((await signIn(app.baseUrl, email)).response.status).toBe(403);
  });
});
