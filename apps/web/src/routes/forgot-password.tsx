import { createFileRoute, redirect } from "@tanstack/react-router";
import { appConfig } from "@/config/app.config";
import { ForgotPasswordForm } from "@/features/auth/password-reset";

export const Route = createFileRoute("/forgot-password")({
  staticData: {
    key: "forgot-password",
    layout: "auth-side",
    chrome: { container: "gutterless", footer: false },
  },
  beforeLoad: ({ context }) => {
    if (context.session) throw redirect({ to: appConfig.authenticatedEntryPath });
  },
  component: ForgotPasswordForm,
});
