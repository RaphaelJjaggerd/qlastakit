// Auth email caps (PRD 2.3), on real Postgres: the per-address caps are silent, the per-IP cap
// is a 429 `rate_limited` before the route runs. Counters live in auth_email_send.
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../test/harness";
import { testUrl } from "../../test/urls";
import { PASSWORD, requestReset } from "../../test/auth";
import { loadEnv } from "../env";

const IP_HEADER = "x-test-client-ip";
const fresh = () => `${randomUUID()}@example.com`;

const signUp = (baseUrl: string, email: string, ip: string) =>
  fetch(`${baseUrl}/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", [IP_HEADER]: ip },
    body: JSON.stringify({ name: "Test User", email, password: PASSWORD }),
  });

const post = (baseUrl: string, path: string, body: unknown, ip: string) =>
  fetch(`${baseUrl}/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", [IP_HEADER]: ip },
    body: JSON.stringify(body),
  });

describe("auth email caps", () => {
  const sql = postgres(testUrl, { max: 1, onnotice: () => {} });
  const sent = async (address: string, kind?: "verification" | "reset") =>
    (
      await sql<{ n: number }[]>`
        select count(*)::int as n from auth_email_send
        where address = ${address} and (${kind ?? null}::text is null or kind = ${kind ?? null})`
    )[0]!.n;
  afterAll(() => sql.end());

  const start = (extra: Partial<ReturnType<typeof loadEnv>>) =>
    startApp({
      env: { ...loadEnv(), AUTH_RATE_LIMIT: false, TRUSTED_IP_HEADER: IP_HEADER, ...extra },
    });

  describe("per address", () => {
    let app: Awaited<ReturnType<typeof startApp>>;
    beforeAll(async () => {
      app = await start({ AUTH_EMAIL_ADDRESS_MAX: 2, AUTH_EMAIL_IP_MAX: 1000 });
    });
    afterAll(() => app.close());

    it("skips the send over the cap, answers as usual, and counts verification and reset apart", async () => {
      const email = fresh();
      const ip = "203.0.113.10";
      expect((await signUp(app.baseUrl, email, ip)).status).toBe(200); // verification 1
      const resend = () => post(app.baseUrl, "/send-verification-email", { email }, ip);
      const second = await resend(); // verification 2
      expect(second.status).toBe(200);
      const secondBody = await second.json();
      await expect.poll(() => sent(email, "verification")).toBe(2);

      const third = await resend(); // over the cap
      expect(third.status).toBe(200);
      expect(await third.json()).toEqual(secondBody);
      // The suppressed send was not recorded. (Nothing was queued either; the queue itself is
      // not inspected here.)
      expect(await sent(email, "verification")).toBe(2);

      // Reset has its own count.
      const reset = await requestReset(app.baseUrl, email, "/reset-password");
      expect(reset.status).toBe(200);
      await expect.poll(() => sent(email, "reset")).toBe(1);
    });
  });

  describe("per IP", () => {
    let app: Awaited<ReturnType<typeof startApp>>;
    beforeAll(async () => {
      app = await start({ AUTH_EMAIL_ADDRESS_MAX: 1000, AUTH_EMAIL_IP_MAX: 2 });
    });
    afterAll(() => app.close());

    it("answers 429 rate_limited before the route runs once an IP has had its emails, other IPs unaffected", async () => {
      const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
      // A send is recorded in the background after the response, so wait for each one.
      for (let i = 0; i < 2; i++) {
        const email = fresh();
        expect((await signUp(app.baseUrl, email, ip)).status).toBe(200);
        await expect.poll(() => sent(email)).toBe(1);
      }

      const blocked = fresh();
      const res = await signUp(app.baseUrl, blocked, ip);
      expect(res.status).toBe(429);
      expect(((await res.json()) as { code: string }).code).toBe("rate_limited");
      // The route never ran: no account was made.
      const users = await sql`select 1 from "user" where email = ${blocked}`;
      expect(users.length).toBe(0);

      // The reset path is held to the same cap, with the same code.
      const reset = await requestReset(app.baseUrl, fresh(), "/reset-password");
      expect(reset.status).toBe(200); // requestReset sends no IP header: another (unknown) bucket
      const resetFromIp = await post(
        app.baseUrl,
        "/request-password-reset",
        { email: fresh() },
        ip,
      );
      expect(resetFromIp.status).toBe(429);
      expect(((await resetFromIp.json()) as { code: string }).code).toBe("rate_limited");

      expect((await signUp(app.baseUrl, fresh(), "192.0.2.77")).status).toBe(200);
    });

    it("holds an unverified sign-in, which the before-hook does not see, to the same cap by skipping the send", async () => {
      const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
      const email = fresh();
      expect((await signUp(app.baseUrl, email, ip)).status).toBe(200); // 1 of 2
      await expect.poll(() => sent(email)).toBe(1);
      const other = fresh();
      expect((await signUp(app.baseUrl, other, ip)).status).toBe(200); // 2 of 2
      await expect.poll(() => sent(other)).toBe(1);
      const signIn = await post(app.baseUrl, "/sign-in/email", { email, password: PASSWORD }, ip);
      expect(signIn.status).toBe(403); // unverified, as always
      await new Promise((r) => setTimeout(r, 300));
      expect(await sent(email)).toBe(1);
    });
  });
});
