import { createFileRoute, redirect } from "@tanstack/react-router";
import { appConfig } from "@/config/app.config";
import { ResetPasswordForm } from "@/features/auth/password-reset";

export const Route = createFileRoute("/reset-password")({
  staticData: {
    key: "reset-password",
    layout: "auth-side",
    chrome: { container: "gutterless", footer: false },
  },
  beforeLoad: ({ context }) => {
    if (context.session) throw redirect({ to: appConfig.authenticatedEntryPath });
  },
  // The emailed link lands here with `?token=…`, or `?error=…` when the API refused the token.
  validateSearch: (search: Record<string, unknown>): { token?: string; error?: string } => ({
    ...(typeof search.token === "string" && { token: search.token }),
    ...(typeof search.error === "string" && { error: search.error }),
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token, error } = Route.useSearch();
  return <ResetPasswordForm token={token} failed={error !== undefined} />;
}
