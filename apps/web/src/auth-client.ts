// The Better Auth client (PRD 3.3: Better Auth's own client for everything it owns; these
// routes stay outside the generated client). It never imports the server's `auth` type: any
// additional field the server declares is declared here by hand. None yet; 2.6a adds the
// organization plugin and its `personal` flag.
import { createAuthClient } from "better-auth/react";
import { serverApiUrl } from "./api-url";

type Options = {
  /** Test seam: answers the client's requests instead of the network. */
  fetch?: typeof fetch;
};

// The browser uses its own origin (the Vite proxy or the deploy's proxy rule send /api on);
// server-side code has no origin and uses the internal API URL, which already ends in /api.
function baseURL(): string {
  if (typeof window !== "undefined") return `${window.location.origin}/api/auth`;
  return `${serverApiUrl()}/auth`;
}

export function createWebAuthClient(options: Options = {}) {
  return createAuthClient({
    baseURL: baseURL(),
    fetchOptions: options.fetch ? { customFetchImpl: options.fetch } : undefined,
  });
}

export type WebAuthClient = ReturnType<typeof createWebAuthClient>;
