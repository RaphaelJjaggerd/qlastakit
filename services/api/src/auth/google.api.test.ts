// Google sign-in is on only when both Google env vars are set (PRD 2.3). Dummy values: nothing
// here talks to Google, so the callback and linking are not exercised by these tests.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../test/harness";
import { loadEnv } from "../env";

const signInWithGoogle = (baseUrl: string) =>
  fetch(`${baseUrl}/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "google", callbackURL: "/" }),
  });

const config = async (baseUrl: string) =>
  (await (await fetch(`${baseUrl}/config`)).json()) as { googleSignIn: boolean };

describe("google sign-in off", () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  beforeAll(async () => {
    app = await startApp({
      env: { ...loadEnv(), GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined },
    });
  });
  afterAll(() => app.close());

  it("reports it off and refuses the provider", async () => {
    expect(await config(app.baseUrl)).toEqual({ googleSignIn: false });
    const res = await signInWithGoogle(app.baseUrl);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe("PROVIDER_NOT_FOUND");
  });
});

describe("google sign-in on", () => {
  let app: Awaited<ReturnType<typeof startApp>>;
  beforeAll(async () => {
    app = await startApp({
      env: { ...loadEnv(), GOOGLE_CLIENT_ID: "dummy-id", GOOGLE_CLIENT_SECRET: "dummy-secret" },
    });
  });
  afterAll(() => app.close());

  it("reports it on and sends the browser to Google with the redirect back to us", async () => {
    expect(await config(app.baseUrl)).toEqual({ googleSignIn: true });
    const res = await signInWithGoogle(app.baseUrl);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const target = new URL(url);
    expect(target.origin).toBe("https://accounts.google.com");
    expect(target.searchParams.get("client_id")).toBe("dummy-id");
    expect(target.searchParams.get("redirect_uri")).toBe(
      `${loadEnv().BETTER_AUTH_URL}/api/auth/callback/google`,
    );
  });
});

describe("google env", () => {
  it("refuses to boot with only one of the two variables", () => {
    expect(() =>
      loadEnv({ ...process.env, GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "" }),
    ).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() =>
      loadEnv({ ...process.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "y" }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() =>
      loadEnv({ ...process.env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }),
    ).not.toThrow();
  });
});
