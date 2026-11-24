// The session behind an interface, backed by Better Auth's httpOnly cookie session.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { WebAuthClient } from "./auth-client";

export type Role = "owner" | "admin" | "member";

export interface Session {
  user: { name: string; email: string };
  authority: Role[];
}

export interface SessionSource {
  get(): Promise<Session | null>;
  signOut(): Promise<void>;
}

// On the server the before-load check has no browser cookie of its own: forward the one on
// the incoming request (PRD 3.3). In the browser the cookie goes with the request itself.
const incomingCookie = createServerFn({ method: "GET" }).handler(
  () => getRequestHeader("cookie") ?? null,
);

async function forwardedHeaders(): Promise<Record<string, string>> {
  if (typeof window !== "undefined") return {};
  const cookie = await incomingCookie();
  return cookie ? { cookie } : {};
}

/**
 * Reads the session from Better Auth. Roles come from org membership (2.6b), so until then a
 * signed-in user has no roles: they pass any route with empty authority and none that names one.
 */
export function createAuthSession(client: WebAuthClient): SessionSource {
  return {
    get: async () => {
      const { data } = await client.getSession({
        fetchOptions: { headers: await forwardedHeaders() },
      });
      if (!data) return null;
      return { user: { name: data.user.name, email: data.user.email }, authority: [] };
    },
    signOut: async () => {
      await client.signOut();
    },
  };
}
