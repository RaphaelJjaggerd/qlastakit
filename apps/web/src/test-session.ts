// Test helper: the real Better Auth client and session source, with the network replaced by a
// fetch that answers `get-session` like the API does (a session object, or null with no cookie).
import { createWebAuthClient } from "./auth-client";
import { createAuthSession, type Session, type SessionSource } from "./session";

export function sessionFor(
  session: Pick<Session, "user"> | null,
  // Answers every other request (sign-in, sign-up) the form tests make.
  other?: typeof globalThis.fetch,
): SessionSource {
  const now = new Date().toISOString();
  const body = session && {
    session: {
      id: "s1",
      userId: "u1",
      token: "t",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      createdAt: now,
      updatedAt: now,
    },
    user: { id: "u1", emailVerified: false, createdAt: now, updatedAt: now, ...session.user },
  };
  const fetch: typeof globalThis.fetch = async (input, init) =>
    other && !new Request(input, init).url.endsWith("/get-session")
      ? other(input, init)
      : new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
  return createAuthSession(createWebAuthClient({ fetch }));
}
