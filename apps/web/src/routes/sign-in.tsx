import { createFileRoute, redirect } from "@tanstack/react-router";
import { appConfig } from "@/config/app.config";
import { type AuthNotice, AuthForm } from "@/features/auth/auth-form";

export const Route = createFileRoute("/sign-in")({
  // The auth layout frames its own content, so no padding or footer from the container.
  staticData: {
    key: "sign-in",
    layout: "auth-side",
    chrome: { container: "gutterless", footer: false },
  },
  // Already signed in: nothing to do here.
  beforeLoad: ({ context }) => {
    if (context.session) throw redirect({ to: appConfig.authenticatedEntryPath });
  },
  // The verification link comes back here: `?verified=1`, or `?error=…` for a bad token.
  // (TanStack parses `1` to a number.)
  // Optional keys, so links to /sign-in need no search.
  // `?reset=1` is the redirect after a password reset.
  validateSearch: (
    search: Record<string, unknown>,
  ): { verified?: 1; reset?: 1; error?: string; invite?: string; email?: string } => ({
    ...(String(search.verified) === "1" && { verified: 1 as const }),
    ...(String(search.reset) === "1" && { reset: 1 as const }),
    ...(typeof search.error === "string" && { error: search.error }),
    // An invitation the user is on the way to accept (PRD 2.3), and its address.
    ...(typeof search.invite === "string" && search.invite && { invite: search.invite }),
    ...(typeof search.email === "string" && search.email && { email: search.email }),
  }),
  component: SignIn,
});

// `?error=` has two senders with different spellings:
// - The verification link (better-auth `email-verification.mjs`, `redirectOnError`) sends its
//   upper-case error keys: INVALID_TOKEN, TOKEN_EXPIRED, USER_NOT_FOUND, INVALID_USER.
// - The Google callback (`callback.mjs`) sends lower-case words, e.g. `account_not_linked`,
//   or `access_denied` when consent is cancelled.
const VERIFY_LINK_ERRORS = ["INVALID_TOKEN", "TOKEN_EXPIRED", "USER_NOT_FOUND", "INVALID_USER"];

function errorNotice(error: string): AuthNotice {
  if (error === "account_not_linked") return "accountNotLinked";
  if (VERIFY_LINK_ERRORS.includes(error)) return "linkInvalid";
  return "signInFailed";
}

function SignIn() {
  const { verified, reset, error, invite, email } = Route.useSearch();
  const notice = error
    ? errorNotice(error)
    : verified
      ? "verified"
      : reset
        ? "passwordReset"
        : undefined;
  return <AuthForm mode="sign-in" notice={notice} invite={invite} email={email} />;
}
