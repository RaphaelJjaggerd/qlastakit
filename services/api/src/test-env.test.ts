import { describe, expect, it } from "vitest";
import config from "../../../playwright.config.mts";
import { testEnv } from "../test/urls";
import { loadEnv } from "./env";

// What a developer's root .env (loaded by mise, or by `--env-file`) puts in the process
// environment: a real email provider, which no test or smoke run may use.
const planted = { EMAIL_ADAPTER: "resend", EMAIL_FROM: "me@real.dev", RESEND_API_KEY: "re_real" };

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

  it("the smoke API server does not run the start script that reads the root .env", () => {
    const api = (config.webServer as unknown[])[0] as { command: string };
    expect(api.command).not.toMatch(/\bstart\b/);
    expect(api.command).toMatch(/\bserve\b/);
  });

  it("the smoke web server is told to skip the root env file", () => {
    const web = (config.webServer as unknown[])[1] as { env: Record<string, string> };
    expect(web.env.NO_ROOT_ENV).toBe("1");
  });
});
