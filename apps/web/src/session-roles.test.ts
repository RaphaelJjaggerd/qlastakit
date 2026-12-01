// The route authority is the active member's org role, loaded with the session (PRD 3.3).
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

async function authorityFor(activeOrganizationId: string | null, memberRole: string | null) {
  const { createAuthSession } = await import("./session");
  const { createWebAuthClient } = await import("./auth-client");
  const now = new Date().toISOString();
  const calls: string[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new Request(input, init).url;
    calls.push(url);
    if (url.endsWith("/get-session")) {
      return json({
        session: {
          id: "s",
          userId: "u",
          token: "t",
          expiresAt: now,
          createdAt: now,
          updatedAt: now,
          activeOrganizationId,
        },
        user: {
          id: "u",
          name: "A",
          email: "a@example.com",
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      });
    }
    return json(memberRole && { id: "m", role: memberRole });
  };
  const session = await createAuthSession(createWebAuthClient({ fetch })).get();
  return { authority: session?.authority, calls };
}

describe("session authority", () => {
  it("is the active member's role", async () => {
    expect((await authorityFor("o1", "admin")).authority).toEqual(["admin"]);
  });

  it("is empty, with no member lookup, when the session has no active org", async () => {
    const { authority, calls } = await authorityFor(null, null);
    expect(authority).toEqual([]);
    expect(calls.some((u) => u.includes("get-active-member"))).toBe(false);
  });

  it("is empty when the member lookup returns nothing", async () => {
    expect((await authorityFor("o1", null)).authority).toEqual([]);
  });
});
