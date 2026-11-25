// Auth email caps (PRD 2.3), on real Postgres: the per-address caps are silent, the per-IP cap
// is a 429 `rate_limited` before the route runs. Counters live in auth_email_send.
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../test/harness";
import { testUrl } from "../../test/urls";
import { PASSWORD, requestReset } from "../../test/auth";
import { loadEnv } from "../env";

const IP_HEADER = "x-test-client-ip";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Emails that actually reached the console adapter for an address (what the cap is about),
// read from the files the adapter saved, not from the counter table.
async function emailsTo(address: string) {
  const dir = loadEnv().EMAIL_CONSOLE_DIR;
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".html"));
  let n = 0;
  for (const name of names) {
    if ((await readFile(join(dir, name), "utf8")).startsWith(`<!-- to: ${address} -->`)) n++;
  }
  return n;
}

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

  const start = (
    extra: Partial<ReturnType<typeof loadEnv>>,
    logStream?: { write(line: string): void },
  ) =>
    startApp({
      env: { ...loadEnv(), AUTH_RATE_LIMIT: false, TRUSTED_IP_HEADER: IP_HEADER, ...extra },
      logStream,
    });

  describe("per address", () => {
    let app: Awaited<ReturnType<typeof startApp>>;
    const logs: string[] = [];
    beforeAll(async () => {
      app = await start(
        { AUTH_EMAIL_ADDRESS_MAX: 2, AUTH_EMAIL_IP_MAX: 1000, LOG_LEVEL: "warn" },
        { write: (line) => void logs.push(line) },
      );
    });
    afterAll(() => app.close());

    it("skips the send over the cap, answers as usual, and counts verification and reset apart", async () => {
      const email = fresh();
      const ip = "203.0.113.10";
      expect((await signUp(app.baseUrl, email, ip)).status).toBe(200); // verification 1
      // Sends are spaced over a second: the verification token is a JWT with whole-second
      // times, and it is the key and the file name, so two links in the same second are one
      // file. A wrong extra send must be a new file to be seen.
      const resend = async () => {
        await sleep(1100);
        return post(app.baseUrl, "/send-verification-email", { email }, ip);
      };
      const second = await resend(); // verification 2
      expect(second.status).toBe(200);
      const secondBody = await second.json();
      await expect.poll(() => sent(email, "verification")).toBe(2);
      // The send job worker polls every 0.5 s, one job at a time.
      await expect.poll(() => emailsTo(email), { timeout: 10_000 }).toBe(2);

      const third = await resend(); // over the cap
      expect(third.status).toBe(200);
      expect(await third.json()).toEqual(secondBody);

      // Reset has its own count. Its email arriving is the barrier: an email the third
      // request wrongly queued would have been delivered by then or just after.
      const reset = await requestReset(app.baseUrl, email, "/reset-password");
      expect(reset.status).toBe(200);
      await expect.poll(() => sent(email, "reset")).toBe(1);
      await expect.poll(() => emailsTo(email), { timeout: 10_000 }).toBe(3);
      await sleep(2000);
      // 2 verification + 1 reset reached the adapter; the third verification did not.
      expect(await emailsTo(email)).toBe(3);
      expect(await sent(email, "verification")).toBe(2);
      // The suppressed send was logged, without the address.
      const suppressed = logs.filter((l) => l.includes("verification email suppressed"));
      expect(suppressed.length).toBe(1);
      expect(suppressed[0]).not.toContain(email);
    }, 30_000);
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
      // A later second than the sign-up, so a wrongly queued link would be a new file.
      await sleep(1100);
      const signIn = await post(app.baseUrl, "/sign-in/email", { email, password: PASSWORD }, ip);
      expect(signIn.status).toBe(403); // unverified, as always
      await expect.poll(() => emailsTo(email), { timeout: 10_000 }).toBe(1);
      await sleep(2000);
      expect(await emailsTo(email)).toBe(1); // the sign-in sent no new email
      expect(await sent(email)).toBe(1);
    }, 30_000);
  });

  describe("parallel requests", () => {
    it("records at most the address cap in the counter when many requests arrive at once from many IPs", async () => {
      const app = await start({ AUTH_EMAIL_ADDRESS_MAX: 3, AUTH_EMAIL_IP_MAX: 1000 });
      try {
        const email = fresh();
        expect((await signUp(app.baseUrl, email, "203.0.113.50")).status).toBe(200);
        await Promise.all(
          Array.from({ length: 20 }, (_, i) =>
            post(app.baseUrl, "/send-verification-email", { email }, `203.0.113.${100 + i}`),
          ),
        );
        await expect.poll(() => sent(email, "verification")).toBe(3);
        // This proves the counter rows only. Requests in one second share one token, so one
        // email file, and the email count could not tell 3 sends from 20. The per-IP parallel
        // test below proves the effect (distinct addresses, so distinct files).
        await sleep(2000);
        expect(await sent(email, "verification")).toBe(3);
      } finally {
        await app.close();
      }
    }, 30_000);

    it("queue at most the IP cap when many sign-ups arrive at once from one IP", async () => {
      const app = await start({ AUTH_EMAIL_ADDRESS_MAX: 1000, AUTH_EMAIL_IP_MAX: 3 });
      try {
        const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
        const emails = Array.from({ length: 15 }, fresh);
        await Promise.all(emails.map((email) => signUp(app.baseUrl, email, ip)));
        const delivered = async () => {
          let n = 0;
          for (const email of emails) n += await emailsTo(email);
          return n;
        };
        await expect.poll(delivered, { timeout: 15_000 }).toBe(3);
        await sleep(2000);
        const rows = await sql<{ n: number }[]>`
          select count(*)::int as n from auth_email_send where ip = ${ip}`;
        expect(rows[0]!.n).toBe(3);
        expect(await delivered()).toBe(3);
      } finally {
        await app.close();
      }
    }, 30_000);
  });
});
