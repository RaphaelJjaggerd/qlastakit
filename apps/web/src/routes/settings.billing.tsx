import { createFileRoute } from "@tanstack/react-router";
import { protect } from "@/access";
import { BillingPage } from "@/features/billing/billing-page";

export const Route = createFileRoute("/settings/billing")({
  // Billing is for the owner and admins (PRD 2.3); the API enforces it too.
  ...protect("org-billing", ["owner", "admin"], {
    headerKey: "billing.title",
    container: "contained",
  }),
  component: () => <BillingPage />,
});
