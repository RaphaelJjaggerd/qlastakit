// Password reset and the auth rate limiter, on real Postgres (PRD 2.3).
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testUrl } from "../../test/urls";
import { findConsoleEmail } from "../adapters/email/adapter";
import { loadEnv } from "../env";
import {
  followResetLink,
  PASSWORD,
  requestReset,
  setNewPassword,
  signIn,
  signUpUser,
} from "../../test/auth";
import { startApp } from "../../test/harness";

const NEW_PASSWORD = "a different long passphrase";
const RESET_CALLBACK = "/reset-password";

describe("password reset", () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  it("the emailed link carries a token that sets a new password; the old one stops working", async () => {
    const { email } = await signUpUser(app.baseUrl);
    const seen = await findConsoleEmail(loadEnv().EMAIL_CONSOLE_DIR, email);

    expect((await requestReset(app.baseUrl, email, RESET_CALLBACK)).status).toBe(200);
    const link = await followResetLink(app.baseUrl, email, seen);
    expect(link.status).toBe(302);
    expect(link.location.pathname).toBe(RESET_CALLBACK);
    expect(link.token).toBeTruthy();

    expect((await setNewPassword(app.baseUrl, link.token!, NEW_PASSWORD)).status).toBe(200);
    expect((await signIn(app.baseUrl, email, PASSWORD)).response.status).toBe(401);
    expect((await signIn(app.baseUrl, email, NEW_PASSWORD)).response.status).toBe(200);

    // A token is good once.
    expect((await setNewPassword(app.baseUrl, link.token!, "yet another passphrase")).status).toBe(
      400,
    );
  });

  it("a garbage token is refused and goes back to the page with an error", async () => {
    const bad = await setNewPassword(app.baseUrl, "garbage", NEW_PASSWORD);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code: string }).code).toBe("INVALID_TOKEN");

    // Following a bad link sends the browser back to the page with an error, not a token.
    const opened = await fetch(
      `${app.baseUrl}/auth/reset-password/garbage?callbackURL=${RESET_CALLBACK}`,
      { redirect: "manual" },
    );
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toMatch(/error=INVALID_TOKEN/);
  });

  it("answers an unknown address like a known one", async () => {
    const { email } = await signUpUser(app.baseUrl);
    const known = await requestReset(app.baseUrl, email, RESET_CALLBACK);
    const unknown = await requestReset(app.baseUrl, `${randomUUID()}@example.com`, RESET_CALLBACK);
    expect(unknown.status).toBe(known.status);
    expect(await unknown.json()).toEqual(await known.json());
  });
});

describe("auth rate limits", () => {
  const withLimits = (extra: Partial<ReturnType<typeof loadEnv>> = {}) =>
    startApp({ env: { ...loadEnv(), AUTH_RATE_LIMIT: true, ...extra } });

  const attempt = (baseUrl: string, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ email: "nobody@example.com", password: "whatever long" }),
    });

  it("answers 429 with X-Retry-After once sign-in is over its limit, and stores the count in Postgres", async () => {
    const app = await withLimits();
    try {
      // Sign-in allows 3 requests per 10 seconds (Better Auth's built-in rule).
      for (let i = 0; i < 3; i++) expect((await attempt(app.baseUrl)).status).toBe(401);
      const limited = await attempt(app.baseUrl);
      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get("x-retry-after"))).toBeGreaterThan(0);

      const sql = postgres(testUrl, { max: 1, onnotice: () => {} });
      try {
        const rows = await sql<{ count: number }[]>`select count from rate_limit`;
        expect(rows.length).toBeGreaterThan(0);
      } finally {
        await sql.end();
      }
    } finally {
      await app.close();
    }
  });

  it("counts per client IP, read from the header named by TRUSTED_IP_HEADER", async () => {
    const app = await withLimits({ TRUSTED_IP_HEADER: "x-test-client-ip" });
    try {
      const from = (ip: string) => attempt(app.baseUrl, { "x-test-client-ip": ip });
      for (let i = 0; i < 3; i++) expect((await from("203.0.113.1")).status).toBe(401);
      expect((await from("203.0.113.1")).status).toBe(429);
      // Another client is untouched, and a header the app was not told to trust is ignored.
      expect((await from("203.0.113.2")).status).toBe(401);
      const spoof = await attempt(app.baseUrl, { "x-forwarded-for": "203.0.113.1" });
      expect(spoof.status).not.toBe(429);
    } finally {
      await app.close();
    }
  });

  it("limits the reset request route too", async () => {
    const app = await withLimits();
    try {
      const ask = () => requestReset(app.baseUrl, `${randomUUID()}@example.com`, RESET_CALLBACK);
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) statuses.push((await ask()).status);
      expect(statuses).toEqual([200, 200, 200, 429]);
    } finally {
      await app.close();
    }
  });
});
