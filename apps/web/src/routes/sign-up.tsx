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
  component: () => <AuthForm mode="sign-up" />,
});
