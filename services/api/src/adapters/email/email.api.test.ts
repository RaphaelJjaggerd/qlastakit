// Email (2.3): console output, the Resend adapter's contract, the send job (a failed send is
// retried, a job running twice sends once) and the production refusal at boot.
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startApp } from "../../../test/harness";
import { testUrl } from "../../../test/urls";
import { waitFor } from "../../../test/wait";
import { loadEnv } from "../../env";
import { JobsService } from "../../jobs/jobs.service";
import {
  createConsoleAdapter,
  createResendAdapter,
  type EmailAdapter,
  findConsoleEmail,
} from "./adapter";
import { EmailService } from "./email.service";

const url = "https://app.example/verify?token=abc";
const tempDir = () => mkdtemp(join(tmpdir(), "emails-"));

const started: JobsService[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(started.splice(0).map((j) => j.onApplicationShutdown()));
});

// An email service on its own JobsService (real Postgres) with a one second retry delay.
async function startEmail(adapter: EmailAdapter) {
  const jobs = new JobsService({ DATABASE_URL: testUrl });
  started.push(jobs);
  const email = new EmailService(jobs, adapter);
  await email.register({ retryDelay: 1 });
  await jobs.start();
  return email;
}

describe("console adapter", () => {
  it("prints one line with to, subject and links, and saves the HTML by key", async () => {
    const dir = await tempDir();
    const lines: string[] = [];
    const adapter = createConsoleAdapter({ dir, log: (l) => lines.push(l) });
    const rendered = { subject: "Hello", html: "<p>hi</p>", text: "hi", links: [url] };
    await adapter.send({ ...rendered, to: "a@example.com", idempotencyKey: "key-1" });
    expect(lines).toEqual([`email to a@example.com: "Hello" ${url}`]);
    expect(await readdir(dir)).toEqual(["key-1.html"]);
    expect(await findConsoleEmail(dir, "a@example.com")).toContain("<p>hi</p>");
    expect(await findConsoleEmail(dir, "b@example.com")).toBeUndefined();
  });

  it("overwrites the file when the same key runs again", async () => {
    const dir = await tempDir();
    const adapter = createConsoleAdapter({ dir, log: () => {} });
    const base = { subject: "S", text: "", links: [], to: "a@example.com", idempotencyKey: "k" };
    await adapter.send({ ...base, html: "first" });
    await adapter.send({ ...base, html: "second" });
    expect(await readdir(dir)).toEqual(["k.html"]);
    expect(await findConsoleEmail(dir, "a@example.com")).toContain("second");
  });
});

describe("resend adapter", () => {
  const email = { subject: "S", html: "<p>x</p>", text: "x", links: [], to: "a@example.com" };

  it("posts the email with the key as Idempotency-Key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (u: string, init: RequestInit) => {
      calls.push({ url: u, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await createResendAdapter({ apiKey: "re_key", from: "App <a@x.dev>", fetch: fake }).send({
      ...email,
      idempotencyKey: "job-7",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("job-7");
    expect(headers.Authorization).toBe("Bearer re_key");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      from: "App <a@x.dev>",
      to: "a@example.com",
      subject: "S",
    });
  });

  it("throws on a refusal, so the job is retried", async () => {
    const fake = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
    const adapter = createResendAdapter({ apiKey: "k", from: "f", fetch: fake });
    await expect(adapter.send({ ...email, idempotencyKey: "k" })).rejects.toThrow(/401/);
  });
});

describe("send job", { timeout: 30_000 }, () => {
  it("retries a failed send until it goes out", async () => {
    const dir = await tempDir();
    const real = createConsoleAdapter({ dir, log: () => {} });
    let attempts = 0;
    const flaky: EmailAdapter = {
      async send(e) {
        attempts += 1;
        if (attempts < 3) throw new Error("provider down");
        await real.send(e);
      },
    };
    const email = await startEmail(flaky);
    await email.sendEmail({
      to: "retry@example.com",
      template: "verify-email",
      data: { url },
      idempotencyKey: `retry-${randomUUID()}`,
    });
    await waitFor(async () => (await findConsoleEmail(dir, "retry@example.com")) !== undefined);
    expect(attempts).toBe(3);
    expect(await findConsoleEmail(dir, "retry@example.com")).toContain(url);
  });

  it("sends once when the job runs twice", async () => {
    // The first run sends and then fails, so pg-boss runs the same job again (same id).
    const dir = await tempDir();
    const real = createConsoleAdapter({ dir, log: () => {} });
    const keys: string[] = [];
    const failsAfterSending: EmailAdapter = {
      async send(e) {
        keys.push(e.idempotencyKey);
        await real.send(e);
        if (keys.length === 1) throw new Error("lost the response");
      },
    };
    const email = await startEmail(failsAfterSending);
    await email.sendEmail({
      to: "twice@example.com",
      template: "verify-email",
      data: { url },
      idempotencyKey: `twice-${randomUUID()}`,
    });
    await waitFor(() => keys.length === 2);
    expect(keys[1]).toBe(keys[0]);
    expect(await readdir(dir)).toEqual([`${keys[0]}.html`]);
  });

  it("queues one send when the caller calls sendEmail twice with the same key", async () => {
    const dir = await tempDir();
    const real = createConsoleAdapter({ dir, log: () => {} });
    let calls = 0;
    const counting: EmailAdapter = {
      async send(e) {
        calls += 1;
        await real.send(e);
      },
    };
    const email = await startEmail(counting);
    // A key is deduped for as long as pg-boss keeps the job, so each run needs a fresh one.
    const key = `../escape/attempt-${randomUUID()}`;
    const request = {
      to: "same-key@example.com",
      template: "verify-email",
      data: { url },
      idempotencyKey: key,
    } as const;
    await email.sendEmail(request);
    await email.sendEmail(request);
    await waitFor(() => calls >= 1);
    // Long enough for a second job to have run if one had been queued.
    await new Promise((r) => setTimeout(r, 2000));
    expect(calls).toBe(1);
    // The file is named by the job id (a UUID), never by the caller's key.
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.html$/,
    );
    expect(files[0]).not.toContain("escape");
  });
});

describe("boot", () => {
  // Production also refuses the fake payments adapter (3.1a), so this env selects Stripe.
  const prod = {
    ...process.env,
    NODE_ENV: "production",
    STORAGE_ADAPTER: "s3",
    PAYMENTS_ADAPTER: "stripe",
    STRIPE_SECRET_KEY: "sk_test_x",
    STRIPE_PRICE_PRO_MONTHLY: "p1",
    STRIPE_PRICE_PRO_YEARLY: "p2",
    STRIPE_PRICE_ONE_TIME: "p3",
    STRIPE_WEBHOOK_SECRET: "whsec_x",
    AI_ADAPTER: "openai-compatible",
    AI_API_KEY: "k",
  };

  it("refuses NODE_ENV=production with the console adapter", () => {
    expect(() => loadEnv({ ...prod, EMAIL_ADAPTER: "console" })).toThrow(
      /refusing to boot[\s\S]*EMAIL_ADAPTER/,
    );
  });

  it("refuses to boot the app in production with the console adapter", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_ADAPTER", "console");
    await expect(startApp()).rejects.toThrow(/refusing to boot[\s\S]*EMAIL_ADAPTER/);
  });

  it("requires the Resend keys only when resend is selected", () => {
    expect(() =>
      loadEnv({ ...process.env, EMAIL_ADAPTER: "resend", EMAIL_FROM: "", RESEND_API_KEY: "" }),
    ).toThrow(/(?=[\s\S]*EMAIL_FROM)(?=[\s\S]*RESEND_API_KEY)/);
    expect(loadEnv({ ...process.env, EMAIL_ADAPTER: "console" }).EMAIL_ADAPTER).toBe("console");
    expect(
      loadEnv({ ...prod, EMAIL_ADAPTER: "resend", EMAIL_FROM: "a@x.dev", RESEND_API_KEY: "re_k" })
        .EMAIL_ADAPTER,
    ).toBe("resend");
  });
});
