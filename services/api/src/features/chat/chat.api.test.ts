// The chat endpoint on the fake AI adapter (PRD 2.4): it refuses a request with no session
// and streams the fake model's reply as SSE.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CodedError, takeAiMessage } from "@qlastakit/core";
import { user } from "@qlastakit/db";
import { FAKE_AI_REPLY } from "../../adapters/ai/adapter";
import { getDb } from "../../db";
import { loadEnv } from "../../env";
import { signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const body = JSON.stringify({
  messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Hi" }] }],
});
const post = (headers: Record<string, string>, payload = body) =>
  fetch(`${app.baseUrl}/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: payload,
  });

describe("AI env", () => {
  it("requires the base URL and key only when openai-compatible is selected", () => {
    const env = {
      ...process.env,
      AI_ADAPTER: "openai-compatible",
      AI_BASE_URL: "",
      AI_API_KEY: "",
    };
    expect(() => loadEnv(env)).toThrow(/(?=[\s\S]*AI_BASE_URL)(?=[\s\S]*AI_API_KEY)/);
    expect(loadEnv({ ...process.env, AI_ADAPTER: "fake" }).AI_ADAPTER).toBe("fake");
  });

  it("refuses the fake adapter in production", () => {
    const prod = {
      ...process.env,
      NODE_ENV: "production",
      EMAIL_ADAPTER: "resend",
      EMAIL_FROM: "a@b.c",
      RESEND_API_KEY: "k",
      PAYMENTS_ADAPTER: "stripe",
      STRIPE_SECRET_KEY: "k",
      STRIPE_PRICE_PRO_MONTHLY: "1",
      STRIPE_PRICE_PRO_YEARLY: "2",
      STRIPE_PRICE_ONE_TIME: "3",
      STRIPE_WEBHOOK_SECRET: "w",
      STORAGE_ADAPTER: "s3",
      AI_BASE_URL: "http://localhost:1/v1",
      AI_API_KEY: "k",
    };
    expect(() => loadEnv({ ...prod, AI_ADAPTER: "fake" })).toThrow(/AI_ADAPTER/);
    expect(loadEnv({ ...prod, AI_ADAPTER: "openai-compatible" }).AI_ADAPTER).toBe(
      "openai-compatible",
    );
  });
});

describe("daily cap", () => {
  const cap = loadEnv().AI_DAILY_CAP;

  it("counts per UTC day and stops at the cap", async () => {
    const db = getDb();
    const { email } = await signUpUser(app.baseUrl);
    const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    const userId = row!.id;
    const noon = new Date("2026-01-01T12:00:00Z");
    for (let i = 0; i < 3; i++) await takeAiMessage(db, userId, 3, noon);
    const over = await takeAiMessage(db, userId, 3, noon).catch((e: unknown) => e);
    expect((over as CodedError).code).toBe("rate_limited");
    // Just before midnight UTC is still the same day; just after it is a fresh day.
    const late = new Date("2026-01-01T23:59:59Z");
    expect(
      ((await takeAiMessage(db, userId, 3, late).catch((e: unknown) => e)) as CodedError).code,
    ).toBe("rate_limited");
    await takeAiMessage(db, userId, 3, new Date("2026-01-02T00:00:00Z"));
  });

  it("refuses the request after the cap with 429 rate_limited, per user", async () => {
    const a = await signUpUser(app.baseUrl);
    const b = await signUpUser(app.baseUrl);
    for (let i = 0; i < cap; i++)
      expect((await (await post({ cookie: a.cookie })).text()).length).toBeGreaterThan(0);
    const res = await post({ cookie: a.cookie });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
    expect((await post({ cookie: b.cookie })).status).toBe(200);
  });

  it("does not count a request that fails validation", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    for (let i = 0; i < cap + 1; i++) {
      expect((await post({ cookie }, JSON.stringify({ messages: [] }))).status).toBe(400);
    }
    expect((await post({ cookie })).status).toBe(200);
  });
});

describe("POST /chat", () => {
  it("refuses a request with no session", async () => {
    const res = await post({});
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("unauthenticated");
  });

  it("streams the fake model's reply as SSE", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await post({ cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const text = await res.text();
    const deltas = [...text.matchAll(/^data: (\{.+\})$/gm)]
      .map((m) => JSON.parse(m[1]!) as { type: string; delta?: string })
      .filter((c) => c.type === "text-delta")
      .map((c) => c.delta)
      .join("");
    expect(deltas).toBe(FAKE_AI_REPLY);
  });

  it("refuses an empty message list", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await post({ cookie }, JSON.stringify({ messages: [] }));
    expect(res.status).toBe(400);
  });

  it("refuses more than 50 messages", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const messages = Array.from({ length: 51 }, (_, i) => ({
      id: `m${i}`,
      role: "user",
      parts: [{ type: "text", text: "Hi" }],
    }));
    const res = await post({ cookie }, JSON.stringify({ messages }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("validation_error");
  });

  it.each([
    ["a message with no parts", [{ role: "user" }]],
    ["an unknown role", [{ id: "m", role: "robot", parts: [{ type: "text", text: "x" }] }]],
    ["a bare string", ["str"]],
  ])("refuses %s with validation_error", async (_name, messages) => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await post({ cookie }, JSON.stringify({ messages }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("validation_error");
  });
});
