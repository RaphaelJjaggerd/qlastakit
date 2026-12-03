// The chat endpoint on the fake AI adapter (PRD 2.4): it refuses a request with no session
// and streams the fake model's reply as SSE.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAKE_AI_REPLY } from "../../adapters/ai/adapter";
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
});
