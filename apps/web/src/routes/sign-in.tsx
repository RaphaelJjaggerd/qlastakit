import { createFileRoute, redirect } from "@tanstack/react-router";
import { appConfig } from "@/config/app.config";
import { AuthForm } from "@/features/auth/auth-form";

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
  validateSearch: (search: Record<string, unknown>): { verified?: 1; error?: string } => ({
    ...(String(search.verified) === "1" && { verified: 1 as const }),
    ...(typeof search.error === "string" && { error: search.error }),
  }),
  component: SignIn,
});

function SignIn() {
  const { verified, error } = Route.useSearch();
  return (
    <AuthForm mode="sign-in" notice={error ? "linkInvalid" : verified ? "verified" : undefined} />
  );
}
