// Test helpers for Better Auth: sign up through the API, follow the verification link from
// the console email (PRD 2.4: tests poll the folder for the newest mail to their own
// address), and sign in. Every call uses its own address (PRD 6).
import { randomUUID } from "node:crypto";
import { findConsoleEmail } from "../src/adapters/email/adapter";
import { loadEnv } from "../src/env";
import { waitFor } from "./wait";

export const PASSWORD = "correct horse battery staple";

const post = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

// Signs up and returns without verifying: the user cannot sign in yet.
export async function signUpUnverified(
  baseUrl: string,
  email = `${randomUUID()}@example.com`,
  callbackURL?: string,
) {
  const res = await fetch(
    `${baseUrl}/auth/sign-up/email`,
    post({ name: "Test User", email, password: PASSWORD, callbackURL }),
  );
  if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  return { email, password: PASSWORD, response: res };
}

// The verification link in the newest console email to `email`, rewritten onto the test
// server (the link carries BETTER_AUTH_URL's origin). `not` skips an email already seen.
export async function verificationLink(baseUrl: string, email: string, not?: string) {
  const dir = loadEnv().EMAIL_CONSOLE_DIR;
  let html: string | undefined;
  await waitFor(async () => {
    html = await findConsoleEmail(dir, email);
    return html !== undefined && html !== not;
  });
  const href = /href="([^"]+)"/.exec(html!)?.[1];
  if (!href) throw new Error(`no link in the email to ${email}`);
  const link = new URL(href.replaceAll("&amp;", "&"));
  return { html: html!, url: `${new URL(baseUrl).origin}${link.pathname}${link.search}` };
}

// Opens the verification link without following its redirect, so the test sees both.
export async function verifyEmail(baseUrl: string, email: string) {
  const { url } = await verificationLink(baseUrl, email);
  return fetch(url, { redirect: "manual" });
}

export async function signIn(baseUrl: string, email: string, password = PASSWORD) {
  const res = await fetch(`${baseUrl}/auth/sign-in/email`, post({ email, password }));
  return { response: res, cookie: cookieOf(res) };
}

// Asks for a reset email. `redirectTo` is where the emailed link sends the browser with the token.
export async function requestReset(baseUrl: string, email: string, redirectTo?: string) {
  return fetch(`${baseUrl}/auth/request-password-reset`, post({ email, redirectTo }));
}

// Opens the emailed reset link without following its redirect and returns the token it carries
// (or the error), as the web page would read them from its query.
// `not` is the email already seen (the address got a verification email at sign-up).
export async function followResetLink(baseUrl: string, email: string, not?: string) {
  const { url } = await verificationLink(baseUrl, email, not);
  const res = await fetch(url, { redirect: "manual" });
  const location = new URL(res.headers.get("location") ?? "", "http://x");
  return { status: res.status, token: location.searchParams.get("token"), location };
}

export async function setNewPassword(baseUrl: string, token: string, newPassword: string) {
  return fetch(`${baseUrl}/auth/reset-password`, post({ token, newPassword }));
}

// A verified, signed-in user: the session cookie is ready to send as a `cookie` header.
export async function signUpUser(baseUrl: string, email = `${randomUUID()}@example.com`) {
  await signUpUnverified(baseUrl, email);
  await verifyEmail(baseUrl, email);
  const { response, cookie } = await signIn(baseUrl, email);
  if (!response.ok) throw new Error(`sign-in failed: ${response.status} ${await response.text()}`);
  return { cookie, email, password: PASSWORD };
}

// A POST with the session cookie and a same-origin header, as the browser sends it.
export function postAuthed(baseUrl: string, cookie: string, path: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json", origin: new URL(baseUrl).origin },
    body: JSON.stringify(body),
  });
}

// Creates an org (not made active) and returns the response status and body.
export async function createOrg(baseUrl: string, cookie: string, name: string) {
  const res = await postAuthed(baseUrl, cookie, "/auth/organization/create", {
    name,
    slug: `${name}-${Math.random().toString(16).slice(2, 10)}`,
  });
  return { status: res.status, body: (await res.json()) as { id?: string; code?: string } };
}
