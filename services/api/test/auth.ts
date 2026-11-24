// Test helper: sign up a user through Better Auth and return the session cookie, ready to
// send as a `cookie` header. Every call uses its own address (PRD 6).
import { randomUUID } from "node:crypto";

export async function signUpUser(baseUrl: string, email = `${randomUUID()}@example.com`) {
  const password = "correct horse battery staple";
  const res = await fetch(`${baseUrl}/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Test User", email, password }),
  });
  if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { cookie, email, password };
}
