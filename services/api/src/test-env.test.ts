import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testEnv } from "../test/urls";
import { loadEnv } from "./env";

// What a developer's root .env (loaded by mise, or by `--env-file`) puts in the process
// environment: a real email provider, which no test or smoke run may use.
const planted = { EMAIL_ADAPTER: "resend", EMAIL_FROM: "me@real.dev", RESEND_API_KEY: "re_real" };

// Importing the Playwright config assigns into process.env; keep that out of this worker.
type Server = { command: string; env: Record<string, string> };
let servers: Server[];
let before: NodeJS.ProcessEnv;
beforeAll(async () => {
  before = { ...process.env };
  servers = ((await import("../../../playwright.config.mts")).default.webServer ?? []) as Server[];
});
afterAll(() => {
  for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
  Object.assign(process.env, before);
});

describe("test and smoke env never come from the root .env", () => {
  it("testEnv overrides a planted EMAIL_ADAPTER=resend with the .env.example value", () => {
    const env = testEnv({ ...process.env, ...planted });
    expect(env.EMAIL_ADAPTER).toBe("console");
    expect(env.RESEND_API_KEY).toBe("");
    expect(loadEnv(env).EMAIL_ADAPTER).toBe("console");
  });

  it("testEnv keeps a real DATABASE_URL, as CI sets one", () => {
    expect(testEnv({ DATABASE_URL: "postgres://ci/db" }).DATABASE_URL).toBe("postgres://ci/db");
  });

  it("testEnv overrides a planted ORGANIZATION_LIMIT", () => {
    expect(testEnv({ ORGANIZATION_LIMIT: "99" }).ORGANIZATION_LIMIT).toBe("5");
  });

  it("the smoke API runs the serve script, and serve passes no env file", () => {
    expect(servers[0]!.command).toBe("pnpm --filter @qlastakit/api serve");
    const pkg = JSON.parse(
      readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(pkg.scripts.serve).not.toMatch(/env-file/);
  });

  it("the smoke web server sets NO_ROOT_ENV and builds as production", () => {
    expect(servers[1]!.env.NO_ROOT_ENV).toBe("1");
    expect(servers[1]!.env.NODE_ENV).toBe("production");
  });
});
