// The Better Auth instance (PRD 2.3). It lives in the API; core never imports it. Mounted at
// /api/auth by app.ts. Cookie sessions only, UUID ids, tables from migration 0002.
import type { SendEmail } from "@qlastakit/core";
import { schema } from "@qlastakit/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Env } from "../env";
import { getDb } from "../db";

// Where the verification link lands after Better Auth has checked the token (a web route).
// The sign-in screen shows the outcome from the query it adds.
export const VERIFIED_CALLBACK = "/sign-in?verified=1";

export function createAuth(
  env: Env,
  deps: { sendEmail: SendEmail; log: (message: string) => void },
) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    // Sign in is refused until the address is verified (403); with this on, sign-up returns
    // no session. (https://www.better-auth.com/docs/authentication/email-password)
    emailAndPassword: { enabled: true, requireEmailVerification: true },
    emailVerification: {
      sendOnSignUp: true,
      // An unverified sign-in attempt sends a fresh link.
      sendOnSignIn: true,
      // Better Auth's docs say not to await the send here (timing), and a throw here would
      // not fail the request anyway. Queueing is the send (PRD 2.4); a failure is logged.
      // The token is new for every link, so each link is its own key and a resend is a
      // real second email. (https://www.better-auth.com/docs/concepts/email)
      sendVerificationEmail: async ({ user, url, token }) => {
        void deps
          .sendEmail({
            to: user.email,
            template: "verify-email",
            data: { url },
            idempotencyKey: `verify-email:${token}`,
          })
          .catch((e: unknown) => deps.log(`could not queue verification email: ${String(e)}`));
      },
    },
    advanced: { database: { generateId: "uuid" } },
  });
}

export type Auth = ReturnType<typeof createAuth>;
