import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { SecurityForm } from "@/features/settings/security-form";

export const Route = createFileRoute("/settings/security")({
  ...protect("security", [], { headerKey: "settings.security.title", container: "contained" }),
  component: () => <SecurityForm />,
});
