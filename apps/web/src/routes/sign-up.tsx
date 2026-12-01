import { createFileRoute, redirect } from "@tanstack/react-router";
import { appConfig } from "@/config/app.config";
import { AuthForm } from "@/features/auth/auth-form";

export const Route = createFileRoute("/sign-up")({
  staticData: {
    key: "sign-up",
    layout: "auth-side",
    chrome: { container: "gutterless", footer: false },
  },
  beforeLoad: ({ context }) => {
    if (context.session) throw redirect({ to: appConfig.authenticatedEntryPath });
  },
  validateSearch: (search: Record<string, unknown>): { invite?: string; email?: string } => ({
    ...(typeof search.invite === "string" && search.invite && { invite: search.invite }),
    ...(typeof search.email === "string" && search.email && { email: search.email }),
  }),
  component: SignUp,
});

function SignUp() {
  const { invite, email } = Route.useSearch();
  return <AuthForm mode="sign-up" invite={invite} email={email} />;
}
