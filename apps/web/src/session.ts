// The session behind an interface, backed by Better Auth's httpOnly cookie session.
import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { appConfig } from "@/config/app.config";
import type { WebAuthClient } from "./auth-client";

export type Role = "owner" | "admin" | "member";

export interface Session {
  user: { name: string; email: string };
  authority: Role[];
}

export interface SessionSource {
  get(): Promise<Session | null>;
  signOut(): Promise<void>;
  /** Resolve to Better Auth's error code on failure (`""` when it sent none), null on success. */
  signIn(email: string, password: string): Promise<string | null>;
  signUp(name: string, email: string, password: string): Promise<string | null>;
  /** Asks for a reset email. The API answers the same for any address, so success says nothing about it. */
  requestPasswordReset(email: string): Promise<string | null>;
  /** Sets the new password with the token from the emailed link. */
  resetPassword(token: string, newPassword: string): Promise<string | null>;
}

// On the server the before-load check has no browser cookie of its own: forward the one on
// the incoming request (PRD 3.3). In the browser the cookie goes with the request itself.
// Server-only, not a server function: a server function is a public RPC endpoint any page
// script can call, and it would hand the httpOnly session token back to the browser.
const incomingCookie = createServerOnlyFn(() => getRequestHeader("cookie") ?? null);

function forwardedHeaders(): Record<string, string> {
  if (typeof window !== "undefined") return {};
  const cookie = incomingCookie();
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
        fetchOptions: { headers: forwardedHeaders() },
      });
      if (!data) return null;
      return { user: { name: data.user.name, email: data.user.email }, authority: [] };
    },
    signOut: async () => {
      await client.signOut();
    },
    signIn: async (email, password) => {
      // The callback is for the fresh link an unverified attempt sends.
      const { error } = await client.signIn.email({
        email,
        password,
        callbackURL: appConfig.emailVerifiedPath,
      });
      return error ? (error.code ?? "") : null;
    },
    signUp: async (name, email, password) => {
      // No session comes back: the address must be verified first (PRD 2.3).
      const { error } = await client.signUp.email({
        name,
        email,
        password,
        callbackURL: appConfig.emailVerifiedPath,
      });
      return error ? (error.code ?? "") : null;
    },
    requestPasswordReset: async (email) => {
      const { error } = await client.requestPasswordReset({
        email,
        redirectTo: appConfig.resetPasswordPath,
      });
      return error ? (error.code ?? "") : null;
    },
    resetPassword: async (token, newPassword) => {
      const { error } = await client.resetPassword({ token, newPassword });
      return error ? (error.code ?? "") : null;
    },
  };
}
