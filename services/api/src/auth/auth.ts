// The Better Auth instance (PRD 2.3). It lives in the API; core never imports it. Mounted at
// /api/auth by app.ts. Cookie sessions only, UUID ids, tables from migration 0002.
import type { SendEmail } from "@qlastakit/core";
import { schema } from "@qlastakit/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { organization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import type { Env } from "../env";
import { getDb } from "../db";
import { clientIp, EMAIL_PATHS, ipCapReached, reserveSend, type EmailKind } from "./email-caps";
import { checkInvite } from "./invite-caps";
import { checkRemoval, checkRoleChange } from "./member-rules";
import { ensurePersonalOrg, personalOrgForSession } from "./personal-org";

// Where the verification link lands after Better Auth has checked the token (a web route).
// The sign-in screen shows the outcome from the query it adds.
export const VERIFIED_CALLBACK = "/sign-in?verified=1";

// Google sign-in needs both keys; the env check refuses one without the other.
export const isGoogleOn = (env: Pick<Env, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">) =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export function createAuth(
  env: Env,
  deps: { sendEmail: SendEmail; log: (message: string) => void; warn: (message: string) => void },
) {
  const db = getDb();
  // Applies the email caps (PRD 2.3) where a send is requested. A suppressed send is logged
  // (no address in the log line) and the caller carries on, so the response is the normal one.
  const queue = async (
    kind: EmailKind,
    user: { email: string },
    request: Request | undefined,
    send: () => Promise<unknown>,
  ) => {
    const ip = clientIp(request?.headers, env);
    const verdict = await reserveSend(db, env, { kind, address: user.email, ip });
    if (verdict !== "ok") {
      deps.warn(`${kind} email suppressed: ${verdict}`);
      return;
    }
    await send();
  };
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // Sign in is refused until the address is verified (403); with this on, sign-up returns
    // no session. (https://www.better-auth.com/docs/authentication/email-password)
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      // Queued like every send, not awaited (timing, and a throw here would not fail the
      // request). Better Auth answers the same whether or not the address has an account.
      // The token is new for every request, so each is its own key.
      // Option names checked against the installed @better-auth/core 1.7.28 types and proved
      // by the tests; the docs page was not fetched.
      sendResetPassword: async ({ user, url, token }, request) => {
        void queue("reset", user, request, () =>
          deps.sendEmail({
            to: user.email,
            template: "reset-password",
            data: { url },
            idempotencyKey: `reset-password:${token}`,
          }),
        ).catch((e: unknown) => deps.log(`could not queue reset email: ${String(e)}`));
      },
    },
    // Google sign-in (PRD 2.3): on only with both keys set. Linking onto an existing user is
    // Better Auth's default and is left alone: it links only when the password account's
    // address is verified, otherwise the callback redirects with `error=account_not_linked`.
    // `requireLocalEmailVerified` is never set to false. Behaviour read from the installed
    // better-auth 1.7.28 `oauth2/link-account.mjs`, not from the docs; the callback itself
    // has not been run against Google.
    ...(isGoogleOn(env) && {
      socialProviders: {
        google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! },
      },
    }),
    account: { accountLinking: { enabled: true } },
    // The limiter covers every auth route (default 100 per 60 s, plus the stricter built-in
    // rules: 3 per 10 s on /sign-in*, /sign-up*, /change-password* and /change-email*; 3 per
    // 60 s on /request-password-reset, /send-verification-email, /forget-password* and the
    // two email-otp paths, per better-auth 1.7.28 rate-limiter/index.mjs) and keeps its
    // counts in the rate_limit table (migration 0003). Enabled explicitly: its own default is
    // on only in production. Option names checked against the installed @better-auth/core
    // 1.7.28 types and proved by the tests; the docs page was not fetched.
    rateLimit: { enabled: env.AUTH_RATE_LIMIT, storage: "database" },
    emailVerification: {
      sendOnSignUp: true,
      // An unverified sign-in attempt sends a fresh link.
      sendOnSignIn: true,
      // Better Auth's docs say not to await the send here (timing), and a throw here would
      // not fail the request anyway. Queueing is the send (PRD 2.4); a failure is logged.
      // The token is a JWT over the address and user id with whole-second times (Better Auth
      // 1.7.28), and it is the key. A link made in a later second is a new key and a real
      // second email; a resend in the same second is the same key and is deduplicated.
      // (https://www.better-auth.com/docs/concepts/email)
      sendVerificationEmail: async ({ user, url, token }, request) => {
        void queue("verification", user, request, () =>
          deps.sendEmail({
            to: user.email,
            template: "verify-email",
            data: { url },
            idempotencyKey: `verify-email:${token}`,
          }),
        ).catch((e: unknown) => deps.log(`could not queue verification email: ${String(e)}`));
      },
    },
    // The per-IP email cap (PRD 2.3): checked before the route runs, so the 429 can carry our
    // code. The limiter's own 429 body has none, so no limiter rule is used for this. Sends
    // the hook does not see (an unverified sign-in) are held to the same cap in `queue`.
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!(EMAIL_PATHS as readonly string[]).includes(ctx.path)) return;
        if (await ipCapReached(db, env, clientIp(ctx.headers, env))) {
          throw new APIError("TOO_MANY_REQUESTS", {
            code: "rate_limited",
            message: "Too many emails from this address, try again later",
          });
        }
      }),
    },
    // Every user gets a personal org at sign-up and every new session starts in it (PRD 2.3).
    // Hook shapes checked against the installed @better-auth/core 1.7.28 types and proved by the
    // tests; the docs page was not fetched.
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensurePersonalOrg(db, user);
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [owner] = await db
              .select({ id: schema.user.id, name: schema.user.name })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!owner) return;
            return { data: { activeOrganizationId: await personalOrgForSession(db, owner) } };
          },
        },
      },
    },
    plugins: [
      organization({
        // v1 has no delete-org screen and no way to lose a personal org (PRD 2.3).
        disableOrganizationDeletion: true,
        // Counts every membership, personal org and joined orgs included (PRD 2.3).
        organizationLimit: env.ORGANIZATION_LIMIT,
        // Accepting needs the session's address verified, on top of the invited address
        // matching it (PRD 2.3: normal email verification applies).
        requireEmailVerificationOnInvitation: true,
        // Queued, not awaited, like the other sends. The link lands on the web accept page,
        // which sends a visitor without a session to sign in or sign up with this address.
        sendInvitationEmail: async ({ id, email, organization, inviter }) => {
          const url = `${env.BETTER_AUTH_URL}/accept-invitation/${id}?email=${encodeURIComponent(email)}`;
          void deps
            .sendEmail({
              to: email,
              template: "invitation",
              data: {
                url,
                organizationName: organization.name,
                inviterName: inviter.user.name,
              },
              idempotencyKey: `invitation:${id}`,
            })
            .catch((e: unknown) => deps.log(`could not queue invitation email: ${String(e)}`));
        },
        organizationHooks: {
          beforeCreateInvitation: async ({ invitation }) => {
            await checkInvite(db, env, invitation);
          },
          beforeUpdateMemberRole: async ({ member, newRole }) => {
            checkRoleChange(member, newRole);
          },
          beforeRemoveMember: async ({ member }) => {
            checkRemoval(member);
          },
        },
        schema: {
          organization: {
            additionalFields: {
              // Set by the user-create hook only, never by a client.
              personal: { type: "boolean", required: false, defaultValue: false, input: false },
            },
          },
        },
      }),
    ],
    advanced: {
      database: { generateId: "uuid" },
      // Behind the proxies the real client IP is in one trusted header, named by env.
      ipAddress: { ipAddressHeaders: [env.TRUSTED_IP_HEADER] },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
