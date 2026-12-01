// The session module must never hand the request cookie back to a browser caller: a server
// function is a public RPC endpoint, so the httpOnly session token would be readable by any
// page script. The cookie is only forwarded to the API on the server.
import { afterEach, describe, expect, it, vi } from "vitest";

const createServerFn = vi.fn();
vi.mock("@tanstack/react-start", () => ({
  createServerFn,
  createServerOnlyFn: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: (name: string) =>
    name === "cookie" ? "better-auth.session_token=secret" : undefined,
}));

afterEach(() => vi.unstubAllGlobals());

describe("session cookie forwarding", () => {
  it("registers no server function, so no RPC endpoint can return the cookie", async () => {
    await import("./session");
    expect(createServerFn).not.toHaveBeenCalled();
  });

  it("forwards the incoming cookie to the API on the server and returns only the user", async () => {
    vi.stubGlobal("window", undefined);
    const { createAuthSession } = await import("./session");
    const { createWebAuthClient } = await import("./auth-client");
    let sentCookie: string | null = null;
    const fetch: typeof globalThis.fetch = async (input, init) => {
      sentCookie = new Request(input, init).headers.get("cookie");
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const session = await createAuthSession(createWebAuthClient({ fetch })).get();
    expect(sentCookie).toBe("better-auth.session_token=secret");
    expect(session).toBeNull();
  });
});

describe("activatePersonalOrganization", () => {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  async function run(orgs: unknown[]) {
    vi.stubGlobal("window", undefined);
    const { createAuthSession } = await import("./session");
    const { createWebAuthClient } = await import("./auth-client");
    const setActive: unknown[] = [];
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.url.endsWith("/organization/list")) return json(orgs);
      if (request.url.endsWith("/organization/set-active")) {
        setActive.push(await request.json());
        return json({});
      }
      return json(null);
    };
    const session = createAuthSession(createWebAuthClient({ fetch }));
    return { ok: await session.activatePersonalOrganization(), setActive };
  }

  it("sets the org flagged personal active (the flag survives the client's parse)", async () => {
    const { ok, setActive } = await run([
      { id: "org-team", name: "Team", personal: false },
      { id: "org-me", name: "Me", personal: true },
    ]);
    expect(ok).toBe(true);
    expect(setActive).toEqual([{ organizationId: "org-me" }]);
  });

  it("resolves false and sets nothing when no org is personal", async () => {
    const { ok, setActive } = await run([{ id: "org-team", name: "Team", personal: false }]);
    expect(ok).toBe(false);
    expect(setActive).toEqual([]);
  });
});
